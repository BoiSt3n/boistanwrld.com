// Called by the database (migration 0017) when an admin account's password sign-in creates a session,
// so the official inbox hears about it even if the browser never reports it.
// Served by api/admin/signin-alert.js (Vercel Hobby allows 12 functions; vercel.json keeps this address).
// Not a browser endpoint: it needs the shared secret in SIGNIN_HOOK_SECRET (also kept in Supabase Vault).
import { timingSafeEqual } from "node:crypto";
import { db, env, isUuid, json } from "./core.js";
import { notifyAdmin, reportError } from "./notify.js";

const same = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
};
const clean = (v, max) => String(v ?? "").replace(/[^\x20-\x7E]/g, "").slice(0, max);

export async function sessionAlert(request) {
  try {
    const secret = env("SIGNIN_HOOK_SECRET");
    if (secret.length < 24) return json({ error: "not configured" }, 503);
    if (!same(request.headers.get("x-hook-secret") || "", secret)) return json({ error: "unauthorized" }, 401);
    let body = {};
    try { body = await request.json(); } catch { return json({ error: "bad request" }, 400); }
    if (!isUuid(body?.user_id)) return json({ error: "bad request" }, 400);
    // Only admin accounts are announced (the database checks too; this keeps the endpoint honest).
    const [row] = await db(`admins?user_id=eq.${body.user_id}&select=user_id`);
    if (!row) return json({ ok: true });
    const res = await fetch(`${env("SUPABASE_URL")}/auth/v1/admin/users/${body.user_id}`, {
      headers: { apikey: env("SUPABASE_SECRET_KEY"), Authorization: `Bearer ${env("SUPABASE_SECRET_KEY")}` },
      signal: AbortSignal.timeout(6000),
    });
    const email = res.ok ? (await res.json())?.email : "";
    await notifyAdmin(
      "Admin password sign-in",
      [
        ["Account", email || body.user_id],
        ["How", "Password accepted. The authenticator code (or a remembered device) is checked next."],
        ["Device", clean(body.user_agent, 120)],
        ["Network address", clean(body.ip, 45)],
        ["Not you?", "Open /admin, press Forget all devices, then reset your password."],
      ],
      body.session_id && isUuid(body.session_id) ? `admin-session/${body.session_id}` : undefined,
    );
    return json({ ok: true });
  } catch (err) {
    console.error("session-alert:", err.message);
    await reportError("session-alert", err);
    return json({ error: "unavailable" }, 502);
  }
}

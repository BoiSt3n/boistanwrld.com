// Who is calling an /api/admin function: the signed-in admin behind the X-Admin-Token header, or null.
import { db, env, isUuid } from "./core.js";

/** The signed-in admin behind this request, or null. */
export async function adminFrom(request) {
  // Its own header, not Authorization: Vercel's preview protection claims that one.
  const token = request.headers.get("x-admin-token") || "";
  if (!token || token.length > 4000) return null;
  const res = await fetch(`${env("SUPABASE_URL")}/auth/v1/user`, {
    headers: { apikey: env("SUPABASE_PUBLISHABLE_KEY"), Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return null;
  const user = await res.json();
  if (!isUuid(user?.id) || !user.email) return null;
  // This function uses the secret key, so the database rules don't check the code for it. Ask the
  // database with the admin's own token instead: same rule as everywhere else (the code was passed
  // in this session, or a remembered device let it in).
  const check = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/am_admin`, {
    method: "POST",
    headers: { apikey: env("SUPABASE_PUBLISHABLE_KEY"), Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: "{}",
    signal: AbortSignal.timeout(8000),
  });
  // Migration 0014 is live, so a missing am_admin means something is wrong: refuse.
  if (!check.ok || (await check.json()) !== true) return null;
  const [row] = await db(`admins?user_id=eq.${user.id}&select=user_id`);
  return row ? { id: user.id, email: user.email } : null;
}

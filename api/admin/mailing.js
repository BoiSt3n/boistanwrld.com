// Sends a mailing from /admin. Admin only: every request must carry a signed-in admin's token.
// The admin's Supabase session token comes in the X-Admin-Token header, and that session
// must have passed the authenticator code.
//   POST { id, action: "test" }  one copy to the admin's own inbox, marked [Test]
//   POST { id, action: "send" }  to everyone still due it; call again to continue a paused one
import { allow, db, env, hash, isUuid, json } from "../_lib/core.js";
import { mailingEmail, sendBatch } from "../_lib/email.js";

const refuse = (error, status) => {
  console.warn(`mailing: refused ${status} ${error}`);
  return json({ error }, status);
};

const BATCH = 25;               // small enough to fit what is left of a free-plan day
const TIME_BUDGET_MS = 240_000; // stop starting new batches well before the function's limit

/** Whether this session passed the authenticator code. Only trust it once Supabase has accepted the token. */
function codePassed(token) {
  try { return JSON.parse(Buffer.from(token.split(".")[1], "base64url")).aal === "aal2"; }
  catch { return false; }
}

/** The signed-in admin behind this request, or null. */
async function adminFrom(request) {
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
  if (check.status === 404) {
    if (!codePassed(token)) return null; // before migration 0014: only the code counts
  } else if (!check.ok || (await check.json()) !== true) {
    return null;
  }
  const [row] = await db(`admins?user_id=eq.${user.id}&select=user_id`);
  return row ? { id: user.id, email: user.email } : null;
}

const MAILING_COLUMNS = "id,subject,body,button_label,button_url,audience,status,total,sent_count,updated_at";
const valid = (m) =>
  m.subject?.trim() && m.body?.trim() &&
  (!m.button_url || (/^https:\/\/[^\s<>"]+$/.test(m.button_url) && m.button_label?.trim()));

async function sendTest(mailing, admin) {
  if (!(await allow(`mail:test:${admin.id}`, 10, 3600))) return json({ error: "slow_down" }, 429);
  const email = mailingEmail(mailing, "00000000-0000-4000-8000-000000000000");
  email.to = [admin.email];
  email.subject = `[Test] ${email.subject}`;
  const out = await sendBatch([email], `mailing-test/${mailing.id}/${Date.now()}`);
  if (out.quota) return json({ error: "quota" }, 429);
  return json({ ok: true, to: admin.email });
}

async function send(mailing) {
  // Claim the mailing so two taps (or two devices) can't send it at the same time.
  const [claimed] = await db("rpc/claim_mailing", { method: "POST", body: { p_mailing: mailing.id } });
  if (!claimed) return json({ error: mailing.status === "sent" ? "already_sent" : "busy" }, 409);
  // Send exactly what was claimed, in case the draft was edited on another device a moment ago.
  if (!valid(claimed)) {
    await db(`mailings?id=eq.${mailing.id}`, { method: "PATCH", body: { status: "paused", last_error: "error" } });
    return json({ error: "incomplete" }, 400);
  }
  mailing = claimed;

  if (claimed.total == null) {
    let total;
    try {
      total = await db("rpc/mailing_recipient_count", { method: "POST", body: { p_mailing: mailing.id } });
    } catch {
      // Before migration 0013: count by loading the list (right up to 1,000 people).
      total = (await db("rpc/mailing_recipients", { method: "POST", body: { p_mailing: mailing.id, p_limit: 1_000_000 } })).length;
    }
    await db(`mailings?id=eq.${mailing.id}`, { method: "PATCH", body: { total } });
    claimed.total = total;
  }

  const started = Date.now();
  let sent = claimed.sent_count;
  let finish = { status: "paused" };
  try {
    while (Date.now() - started < TIME_BUDGET_MS) {
      const people = await db("rpc/mailing_recipients", { method: "POST", body: { p_mailing: mailing.id, p_limit: BATCH } });
      if (!people.length) { finish = { status: "sent", finished_at: new Date().toISOString() }; break; }

      const emails = people.map((p) => ({ ...mailingEmail(mailing, p.token), to: [p.email] }));
      // Same people, same key: a retry of a batch Resend already accepted sends nothing new.
      const key = `mailing/${mailing.id}/${hash(people.map((p) => p.id).sort().join(","))}`;
      const out = await sendBatch(emails, key);
      if (out.quota) { finish = { status: "paused", last_error: "quota" }; break; }

      await db("mailing_sends?on_conflict=mailing_id,subscriber_id", {
        method: "POST",
        body: people.map((p, i) => ({ mailing_id: mailing.id, subscriber_id: p.id, email_id: out.ids[i] ?? null })),
        prefer: "resolution=ignore-duplicates,return=minimal",
      });
      sent += people.length;
      await db(`mailings?id=eq.${mailing.id}`, { method: "PATCH", body: { sent_count: sent } });
    }
  } catch (err) {
    console.error("mailing:", err.message);
    finish = { status: "paused", last_error: "error" };
  }
  try {
    await db(`mailings?id=eq.${mailing.id}`, { method: "PATCH", body: { ...finish, sent_count: sent } });
  } catch (err) {
    // The emails went; only the bookkeeping failed. The claim times out and Continue sending carries on.
    console.error("mailing finish:", err.message);
  }
  return json({ status: finish.status, sent, total: claimed.total, reason: finish.last_error ?? null });
}

export async function POST(request) {
  if (!env("RESEND_API_KEY") || !env("EMAIL_FROM") || !env("SITE_URL") || !env("SUPABASE_PUBLISHABLE_KEY")) {
    const missing = ["RESEND_API_KEY", "EMAIL_FROM", "SITE_URL", "SUPABASE_PUBLISHABLE_KEY"].filter((k) => !env(k));
    return refuse(`unavailable (missing ${missing.join(", ")})`, 503);
  }
  let input;
  try {
    const raw = await request.text();
    if (raw.length > 500) return refuse("invalid", 413);
    input = JSON.parse(raw);
  } catch {
    return refuse("invalid", 400);
  }
  if (!isUuid(input?.id) || !["test", "send"].includes(input?.action)) return refuse("invalid", 400);

  try {
    const admin = await adminFrom(request);
    if (!admin) return refuse("unauthorized", 401);

    const [mailing] = await db(`mailings?id=eq.${input.id}&select=${MAILING_COLUMNS}`);
    if (!mailing) return refuse("not_found", 404);
    if (!valid(mailing)) return refuse("incomplete", 400);

    return input.action === "test" ? await sendTest(mailing, admin) : await send(mailing);
  } catch (err) {
    console.error("mailing:", err.message);
    return json({ error: "unavailable" }, 502);
  }
}

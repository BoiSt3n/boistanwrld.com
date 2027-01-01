// Tells the admin by email when something happens on the site (sign-up, confirm, unsubscribe...).
// Best effort: a failed alert is logged and never changes what the visitor sees.
import { allow, env } from "./core.js";
import { escapeHtml } from "./email.js";
import { captureError } from "./sentry.js";

const INBOX = "boistnofficial@gmail.com";

// Resend's free plan sends 100 emails a day, shared by confirmation emails, booking requests,
// release mailings and these alerts. Routine alerts (sign-up, confirmed, unsubscribed) get a small
// daily share of their own, so a busy day or a sign-up script can't use up the emails fans need.
// Error and sign-in alerts are never held back by it.
export const ROUTINE_PER_DAY = 10;
// A routine alert is sent while the fan waits for "check your inbox", so it gets less time than an
// error or sign-in alert: a slow email service must not hold up their reply (it is best effort anyway).
export const ROUTINE_WAIT_MS = 2500;

const oneLine = (v, max = 200) => String(v ?? "").replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

/**
 * @param {string} title  short headline, e.g. "New sign-up"
 * @param {Array<[string,string]>} facts  label/value pairs shown in the email (all treated as plain text)
 * @param {string} [key]  idempotency key, so a retry of the same event never emails twice
 * @param {{ routine?: boolean }} [opts]  routine: counts against ROUTINE_PER_DAY (skipped once used up)
 */
export async function notifyAdmin(title, facts = [], key, { routine = false } = {}) {
  try {
    if (!env("RESEND_API_KEY") || !env("EMAIL_FROM")) return false;
    if (routine && !(await allow("notify:routine", ROUTINE_PER_DAY, 86400))) return false;
    const site = env("SITE_URL").replace(/\/+$/, "");
    const rows = facts.filter(([, v]) => v != null && v !== "").map(([k, v]) => [oneLine(k, 40), oneLine(v)]);
    const when = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lagos" }).format(new Date());
    const text = [`${title}`, rows.map(([k, v]) => `${k}: ${v}`).join("\n"), `${when} (Lagos time)`, site ? `Dashboard: ${site}/admin` : ""]
      .filter(Boolean).join("\n\n") + "\n";
    const html = `<div style="background:#0B0B0B;color:#F5F5F5;padding:28px 24px;font-family:Outfit,Arial,sans-serif;font-size:16px;line-height:1.6">
<p style="color:#D4AF37;margin:0 0 18px;letter-spacing:.2em;font-size:12px">BOI ST#N · ${escapeHtml(title.toUpperCase())}</p>
${rows.map(([k, v]) => `<p style="margin:0 0 6px"><span style="color:#A8A8A8">${escapeHtml(k)}:</span> ${escapeHtml(v)}</p>`).join("\n")}
<p style="color:#A8A8A8;font-size:13px;margin:24px 0 0">${escapeHtml(when)} (Lagos time)${site ? `<br><a href="${escapeHtml(site)}/admin" style="color:#D4AF37">Open /admin</a>` : ""}</p>
</div>`;
    const headers = { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json" };
    if (key) headers["Idempotency-Key"] = key.slice(0, 250);
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers,
      signal: AbortSignal.timeout(routine ? ROUTINE_WAIT_MS : 6000),
      body: JSON.stringify({
        from: env("EMAIL_FROM"),
        to: [env("ADMIN_ALERT_EMAIL") || env("BOOKING_EMAIL") || INBOX],
        subject: `${oneLine(title, 120)} | boistanwrld.com`,
        text,
        html,
      }),
    });
    // 409 with a key: an earlier alert for the same thing already went out. Not a fault.
    if (res.status === 409 && key) return false;
    if (!res.ok) throw new Error(`Resend ${res.status}`);
    return true;
  } catch (err) {
    console.error("notify:", err.message);
    await captureError("notify", err);
    return false;
  }
}

// One email per place per 15 minutes, so a broken database can't flood the inbox. Kept in memory
// on purpose: it must still work when the database is the thing that is down.
const lastReported = new Map();
const QUIET_MS = 15 * 60_000;
// And no more than this many error emails a day, so a long fault can't use up the emails fans need.
// Sentry still records every one. Counted per running server, so it is a brake, not an exact limit.
export const ERRORS_PER_DAY = 5;
let errorDay = 0;
let errorsToday = 0;

/** Emails the admin that something on the site failed. `where` is a short label like "subscribe"; `seen` is what the visitor saw. */
export async function reportError(where, err, { seen = "a 'try again' message" } = {}) {
  // Sentry keeps the record (with its own limit); the email below is the nudge.
  const recorded = captureError(where, err);
  const now = Date.now();
  if (now - (lastReported.get(where) ?? 0) < QUIET_MS) { await recorded; return false; }
  lastReported.set(where, now);
  const day = Math.floor(now / 86_400_000);
  if (day !== errorDay) { errorDay = day; errorsToday = 0; }
  if (errorsToday >= ERRORS_PER_DAY) { await recorded; return false; }
  errorsToday += 1;
  const what = oneLine(err?.message ?? err, 300);
  const [emailed] = await Promise.all([notifyAdmin(`Site error: ${oneLine(where, 60)}`, [["Where", where], ["What happened", what], ["Visitors saw", seen]], `err/${where}/${Math.floor(now / QUIET_MS)}`), recorded]);
  return emailed;
}

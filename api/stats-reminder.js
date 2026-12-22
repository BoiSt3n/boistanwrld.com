// Once a month (Vercel cron, see vercel.json) reminds the admin to upload new numbers.
// Vercel sends "Authorization: Bearer <CRON_SECRET>"; anything else is refused.
import { timingSafeEqual } from "node:crypto";
import { db, env, json } from "./_lib/core.js";
import { reportError } from "./_lib/notify.js";
import { guard } from "./_lib/sentry.js";

function fromCron(request) {
  const secret = env("CRON_SECRET");
  const given = Buffer.from(request.headers.get("authorization") || "");
  const wanted = Buffer.from(`Bearer ${secret}`);
  return Boolean(secret) && given.length === wanted.length && timingSafeEqual(given, wanted);
}

async function adminEmails() {
  const key = env("SUPABASE_SECRET_KEY");
  const headers = { apikey: key };
  if (key.startsWith("eyJ")) headers.Authorization = `Bearer ${key}`;
  const emails = [];
  for (const { user_id } of await db("admins?select=user_id")) {
    const res = await fetch(`${env("SUPABASE_URL")}/auth/v1/admin/users/${user_id}`, { headers, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`Supabase auth ${res.status}`);
    const user = await res.json();
    if (user.email) emails.push(user.email);
  }
  return emails;
}

async function handleGET(request) {
  if (!fromCron(request)) return json({ error: "unauthorized" }, 401);
  if (!env("RESEND_API_KEY") || !env("EMAIL_FROM") || !env("SITE_URL")) return json({ error: "unconfigured" }, 503);
  try {
    const to = await adminEmails();
    if (!to.length) return json({ ok: true, sent: 0 });
    const site = env("SITE_URL").replace(/\/+$/, "");
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env("RESEND_API_KEY")}`,
        "Content-Type": "application/json",
        // A retried run in the same month sends nothing new.
        "Idempotency-Key": `stats-reminder/${new Date().toISOString().slice(0, 7)}`,
      },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        from: env("EMAIL_FROM"),
        to,
        subject: "Time to update your numbers",
        text: `A new month. Download your Spotify and Apple Music files, then upload them in the Stats tab:\n${site}/admin\n\n1. Spotify for Artists: the audience timeline and each song's timeline.\n2. Apple Music for Artists: the songs list.\n3. Type in the new gender, age, country and city figures.\n`,
      }),
    });
    if (!res.ok) throw new Error(`Resend ${res.status}`);
    return json({ ok: true, sent: to.length });
  } catch (err) {
    console.error("stats-reminder:", err.message);
    await reportError("stats-reminder", err);
    return json({ error: "unavailable" }, 502);
  }
}

export const GET = guard("stats-reminder", handleGET);

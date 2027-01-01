// The /book page. POST: a show, collaboration or press request, saved for /admin and emailed to Stanley.
// GET: the press kit (bio, credit, photos). Visitors never touch the database directly.
import { allow, db, env, hash, ipKey, json, plain, visible } from "./_lib/core.js";
import { escapeHtml } from "./_lib/email.js";
import { mailProblem, needsLookup, quickProblem, SHAPE } from "./_lib/email-check.js";
import { reportError } from "./_lib/notify.js";
import { guard } from "./_lib/sentry.js";

const INBOX = "boistnofficial@gmail.com";
const KINDS = { show: "Show", collab: "Collaboration", press: "Press" };
const FIELDS = { show: ["show_date", "city", "venue"], collab: ["work_url"], press: ["outlet", "deadline"] };
const LABELS = {
  show_date: "Date", city: "City", venue: "Venue or event", work_url: "Their work", outlet: "Outlet", deadline: "Deadline",
};

const mediaUrl = (path) => `${env("SUPABASE_URL").replace(/\/+$/, "")}/storage/v1/object/public/media/${path}`;

/** One line of plain text: no line breaks, single spaces, at most `max` characters. */
const line = (v, max) => plain(v).replace(/\s+/g, " ").trim().slice(0, max + 1);
const isDate = (v) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v && v >= "2000-01-01" && v <= "2100-12-31";
};

/** The request as it will be saved, or [field] for the first thing that's wrong. */
export function readRequest(input) {
  const kind = input?.kind;
  if (typeof kind !== "string" || !Object.hasOwn(KINDS, kind)) return ["kind"];
  const row = {
    kind,
    name: line(input.name, 120),
    email: plain(input.email).trim().toLowerCase(),
    message: plain(input.message).replace(/\r\n?/g, "\n").trim(),
  };
  if (!visible(row.name) || row.name.length > 120) return ["name"];
  if (row.email.length > 254 || !SHAPE.test(row.email)) return ["email"];
  if (!visible(row.message) || row.message.length > 3000) return ["message"];

  for (const field of FIELDS[kind]) {
    const raw = input[field];
    if (raw == null || raw === "") continue;
    if (field === "show_date" || field === "deadline") {
      if (typeof raw !== "string" || !isDate(raw)) return [field];
      row[field] = raw;
    } else if (field === "work_url") {
      const url = plain(raw).trim();
      if (url.length > 500 || !/^https:\/\/[^\s<>"]+$/.test(url)) return [field];
      row[field] = url;
    } else {
      const max = field === "city" ? 80 : 120;
      const value = line(raw, max);
      if (value.length > max) return [field];
      if (value) row[field] = value;
    }
  }
  return row;
}

function requestEmail(row) {
  const site = env("SITE_URL").replace(/\/+$/, "");
  const where = row.kind === "show" ? row.city : row.kind === "press" ? row.outlet : null;
  const subject = `${KINDS[row.kind]} request${where ? `: ${where},` : ""} from ${row.name}`;
  const details = FIELDS[row.kind].filter((f) => row[f]).map((f) => [LABELS[f], row[f]]);
  const pairs = [["From", `${row.name} <${row.email}>`], ...details];
  const text = [
    `${KINDS[row.kind]} request from boistanwrld.com/book`,
    pairs.map(([k, v]) => `${k}: ${v}`).join("\n"),
    row.message,
    `Reply to this email to answer ${row.name}. All requests: ${site}/admin`,
  ].join("\n\n") + "\n";
  const html = `<div style="background:#0B0B0B;color:#F5F5F5;padding:32px 24px;font-family:Outfit,Arial,sans-serif;font-size:16px;line-height:1.6">
<p style="color:#D4AF37;margin:0 0 20px;letter-spacing:.2em;font-size:12px">BOI ST#N · ${escapeHtml(KINDS[row.kind].toUpperCase())} REQUEST</p>
${pairs.map(([k, v]) => `<p style="margin:0 0 6px"><span style="color:#A8A8A8">${escapeHtml(k)}:</span> ${escapeHtml(v)}</p>`).join("\n")}
<p style="margin:20px 0;white-space:pre-wrap">${escapeHtml(row.message)}</p>
<p style="color:#A8A8A8;font-size:13px;margin:28px 0 0">Reply to this email to answer ${escapeHtml(row.name)}.<br><a href="${site}/admin" style="color:#D4AF37">All requests in /admin</a></p>
</div>`;
  return { subject: subject.replace(/[\r\n\t]+/g, " "), text, html };
}

/** Drops a repeat marker, best effort: if this fails too, the marker still runs out in 10 minutes. */
const forget = (key) => db(`rate_limits?key=eq.${encodeURIComponent(key)}`, { method: "DELETE" }).catch(() => {});

async function handlePOST(request) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) return json({ error: "invalid" }, 415);
  let input;
  try {
    const raw = await request.text();
    if (raw.length > 8000) return json({ error: "invalid" }, 413);
    input = JSON.parse(raw);
  } catch {
    return json({ error: "invalid" }, 400);
  }
  if (input?.honeypot) return json({ ok: true }); // a bot filled the hidden field

  const row = readRequest(input);
  if (Array.isArray(row)) return json({ error: "invalid", field: row[0] }, 400);
  // A reply to a misspelt or throwaway address would never reach them.
  const problem = quickProblem(row.email);
  if (problem) return json({ error: "invalid", field: "email", ...problem }, 400);

  if (!env("RESEND_API_KEY") || !env("EMAIL_FROM") || !env("SITE_URL")) {
    console.error("book: email is not configured");
    await reportError("book", new Error("email is not configured: check RESEND_API_KEY, EMAIL_FROM and SITE_URL on Vercel"));
    return json({ error: "unavailable" }, 503);
  }

  // Asking DNS whether their domain takes mail has its own, roomier cap (shared with the signup form).
  if (needsLookup(row.email)) {
    try {
      if (!(await allow(`mail:ip:${ipKey(request)}`, 20, 3600))) return json({ error: "slow_down" }, 429);
      const noMail = await mailProblem(row.email);
      if (noMail) return json({ error: "invalid", field: "email", ...noMail }, 400);
    } catch (err) {
      console.error("book:", err.message);
      await reportError("book", err);
      return json({ error: "unavailable" }, 502);
    }
  }

  // The same request again within 10 minutes is a double tap, or a retry after a dropped reply:
  // it already arrived, so say so without saving or emailing it twice (and without using up a try).
  // "Repeat" is only claimed once the first one is really saved: it may still be on its way, or about to fail.
  const same = `book:same:${hash(JSON.stringify(row))}`;
  const savedMark = `book:done:${hash(JSON.stringify(row))}`;
  let claimed = false;
  try {
    if (!(await allow(same, 1, 600))) {
      const since = new Date(Date.now() - 600_000).toISOString();
      // The first copy may still be saving (a real double tap): give it a few seconds to land.
      for (let tries = 0; tries < 6; tries += 1) {
        const done = await db(`rate_limits?key=eq.${encodeURIComponent(savedMark)}&window_start=gt.${since}&select=key`);
        if (done?.length) return json({ ok: true, repeat: true });
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
      return json({ error: "unavailable" }, 503);
    }
    claimed = true;
    // Each request emails Stanley, so these caps keep a script from flooding his inbox or the email quota.
    const within =
      (await allow(`book:ip:${ipKey(request)}`, 4, 86400)) &&
      (await allow(`book:to:${hash(row.email)}`, 3, 86400)) &&
      (await allow("book:all", 15, 86400));
    if (!within) {
      await forget(same);
      return json({ error: "slow_down" }, 429);
    }
    await db("booking_requests", { method: "POST", body: row, prefer: "return=minimal" });
    // If the mark can't be written, drop the claim instead: a second copy beats a lost request.
    await allow(savedMark, 1, 600).catch(() => forget(same));
  } catch (err) {
    console.error("book:", err.message);
    await reportError("book", err);
    // Not saved, so a retry must go through rather than count as a repeat.
    if (claimed) await forget(same);
    return json({ error: "unavailable" }, 502);
  }

  // Saved: it's in /admin whatever happens to the email.
  try {
    const mail = requestEmail(row);
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ from: env("EMAIL_FROM"), to: [env("BOOKING_EMAIL") || INBOX], reply_to: row.email, ...mail }),
    });
    if (!res.ok) throw new Error(`Resend ${res.status}`);
  } catch (err) {
    console.error("book email:", err.message);
    await reportError("book email", err, { seen: "success: the request is saved in /admin" });
  }
  return json({ ok: true });
}

async function handleGET() {
  try {
    const [[kit], photos] = await Promise.all([
      db("press_kit?select=bio,photo_credit&limit=1"),
      db("press_photos?select=path,full_path,alt&order=sort.asc,created_at.asc&limit=24"),
    ]);
    return json(
      {
        bio: kit?.bio ?? null,
        credit: kit?.photo_credit ?? null,
        photos: photos.map((p) => ({ url: mediaUrl(p.path), full: mediaUrl(p.full_path), alt: p.alt })),
      },
      200,
      { "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=60" },
    );
  } catch (err) {
    console.error("book kit:", err.message);
    await reportError("book kit", err);
    return json({ error: "unavailable" }, 502);
  }
}

export const POST = guard("book", handlePOST);
export const GET = guard("book", handleGET);

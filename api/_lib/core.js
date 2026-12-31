// Shared helpers for the Vercel functions. No dependencies: fetch and node:crypto only.
import { createHash, createHmac } from "node:crypto";

export const env = (name) => process.env[name]?.trim() || "";

/** Today's date in Lagos (UTC+1, no daylight saving): a song comes out at Lagos midnight. */
export const lagosToday = (now = Date.now()) => new Date(now + 3600_000).toISOString().slice(0, 10);

export const json = (data, status = 200, headers = {}) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store", ...headers } });

/** Call Supabase REST with the server-only secret key. Throws on any failure. */
export async function db(path, { method = "GET", body, prefer } = {}) {
  const url = env("SUPABASE_URL");
  const key = env("SUPABASE_SECRET_KEY");
  if (!url || !key) throw new Error("Supabase is not configured");
  const headers = { apikey: key, "Content-Type": "application/json" };
  // Legacy service_role keys are JWTs and also go in Authorization; sb_secret_ keys do not.
  if (key.startsWith("eyJ")) headers.Authorization = `Bearer ${key}`;
  if (prefer) headers.Prefer = prefer;
  const res = await fetch(`${url}/rest/v1/${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Supabase ${res.status}: ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}

/** At most `max` characters, never ending on half an emoji (the database refuses that). */
export const clip = (value, max) => value.slice(0, max).replace(/[\uD800-\uDBFF]$/, "");

export const hash = (value) => createHash("sha256").update(value).digest("hex").slice(0, 32);

export const clientIp = (request) =>
  (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";

/** An IPv6 address's /64 network: one home or phone usually holds a whole /64, so it counts as one visitor. */
export function network(ip) {
  if (!ip.includes(":")) return ip;
  const [head, tail = ""] = ip.toLowerCase().split("::");
  const left = head ? head.split(":") : [], right = tail ? tail.split(":") : [];
  const groups = [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

/**
 * The code a visitor's address is counted under for rate limits. Keyed with a server secret, so the
 * stored codes can't be turned back into addresses by trying every IPv4 address.
 */
export const ipKey = (request) =>
  createHmac("sha256", env("SUPABASE_SECRET_KEY") || "boi-stn").update(network(clientIp(request))).digest("hex").slice(0, 32);

/** true while the caller is within `max` hits per `seconds`. */
export const allow = (key, max, seconds) =>
  db("rpc/rate_hit", { method: "POST", body: { p_key: key, p_max: max, p_seconds: seconds } });

/**
 * Visitor text made safe to store. Postgres can't hold a NUL character and rejects half an emoji
 * (a lone surrogate), so either one used to fail the whole request with "try again" forever.
 * Other control characters are dropped too; line breaks and tabs stay. Anything not a string is "".
 */
export const plain = (value) =>
  typeof value === "string"
    ? value.toWellFormed().replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    : "";

/** Whether text has something you can see: a name of only invisible characters doesn't count. */
export const visible = (value) => /[^\s\u00AD\u034F\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/.test(value);

export const isUuid = (value) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value || "");

export const tokenFrom = (request) => new URL(request.url).searchParams.get("token") || "";

/** A small branded page. `body` must be trusted markup: never pass visitor input into it. */
export function page(title, body, status = 200) {
  return new Response(
    `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="color-scheme" content="dark">
<title>${title} | BOI ST#N</title>
<link rel="preload" href="/fonts/outfit-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/css/page.css">
</head>
<body>
<header class="page-top"><a class="page-logo" href="/">BOI ST#N</a><a class="page-back" href="/">Back to the site</a></header>
<main class="page">
<h1>${title}</h1>
${body}
</main>
</body>
</html>`,
    {
      status,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
      },
    },
  );
}

export const badLink = () =>
  page("This link doesn't work", "<p>It may be incomplete or out of date. Sign up again on the site to get a fresh one.</p>", 404);

export const trouble = () =>
  page("Something went wrong", "<p>Nothing was changed. Please try the link again in a moment.</p>", 502);

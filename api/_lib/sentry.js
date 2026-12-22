// Sends server errors to Sentry. No dependencies: one fetch to Sentry's envelope endpoint.
// Does nothing unless SENTRY_DSN is set. Never throws, and never holds a request for more than 1s.
// No request bodies, headers, addresses or link tokens are sent: only where, what and the stack.
import { randomUUID } from "node:crypto";
import { env } from "./core.js";

export const WAIT_MS = 1000;
// The same error from the same place is sent once a minute per running instance, so a database
// outage can't use up the Sentry quota. Kept in memory: it must work when the database is down.
export const QUIET_MS = 60_000;
// And no more than this many a minute in all, for messages that differ every time.
export const PER_MINUTE = 20;
const sent = new Map();
let minute = 0;
let count = 0;

const SECRETS = ["SUPABASE_SECRET_KEY", "RESEND_API_KEY", "CRON_SECRET", "SIGNIN_HOOK_SECRET"];

/** Text with anything personal or secret taken out. Database errors can quote the row that failed. */
export function scrub(value) {
  // Cut first: the patterns below must never run over a huge message.
  let text = String(value ?? "").slice(0, 2000);
  // A badly pasted key makes fetch quote it back, so these messages are replaced whole.
  if (/is an invalid header value/i.test(text)) return "a request header had an invalid value (check the keys on Vercel)";
  if (/is not valid JSON|in JSON at position/i.test(text)) return "invalid JSON";
  for (const name of SECRETS) if (env(name)) text = text.replaceAll(env(name), "[key]");
  return text
    .replace(/\b(?:sb_secret_|re_|whsec_)[\w-]+/g, "[key]")
    // Database errors are cut at 200 characters, so the closing quote may be missing.
    .replace(/"(details|hint)"\s*:\s*"(?:\\.|[^"\\])*("|\\?$)/g, '"$1":"[removed]"')
    .replace(/Failing row contains.*/gs, "Failing row [removed]")
    .replace(/(invalid input (?:syntax|value) for [^:]*:).*/gs, "$1 [removed]")
    .replace(/(failed to parse [^(]*\().*/gs, "$1[removed])")
    .replace(/"[^"\n]*"@[^\s"<>()=,;]+/g, "[email]")
    .replace(/[^\s"<>()=,;:]+(@|%40)[^\s"<>()=,;]*/g, "[email]")
    .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, "[token]")
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "[id]")
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, "[ip]")
    .replace(/(?:\b[0-9a-f]{1,4}:){2,7}(?::|[0-9a-f]{1,4}\b)(?::[0-9a-f]{1,4}\b)*/gi, "[ip]")
    .replace(/\+?\d[\d -]{8,}\d/g, "[number]")
    .slice(0, 300);
}

// Sentry wants the oldest call first.
function frames(err) {
  const stack = String(err?.stack ?? "");
  const message = String(err?.message ?? "");
  const at = message ? stack.indexOf(message) : 0;
  // A message changed after the stack was made can't be located, so no frames rather than a guess.
  if (at < 0) return [];
  const calls = stack.slice(at + message.length);
  return [...calls.matchAll(/^\s+at (?:(.+?) \()?((?:file:\/\/)?\/[^\n()]+?):(\d+):(\d+)\)?$/gm)]
    .map(([, fn, filename, line, column]) => ({ function: fn || "?", filename, lineno: Number(line), colno: Number(column), in_app: !filename.includes("node_modules") }))
    .reverse()
    .slice(-30);
}

/** Records that something failed. `where` is a short label like "subscribe". */
export async function captureError(where, err) {
  try {
    const dsn = env("SENTRY_DSN");
    if (!dsn) return false;
    const { protocol, username: key, host, pathname } = new URL(dsn);
    const value = scrub(err?.message ?? err);
    const seen = `${where}/${value}`;
    const now = Date.now();
    if (now - (sent.get(seen) ?? 0) < QUIET_MS) return false;
    if (Math.floor(now / 60_000) !== minute) { minute = Math.floor(now / 60_000); count = 0; }
    if (count >= PER_MINUTE) return false;
    count += 1;
    if (sent.size >= 100) sent.clear();
    sent.set(seen, now);
    const id = randomUUID().replaceAll("-", "");
    const stacktrace = frames(err);
    const event = {
      event_id: id,
      timestamp: now / 1000,
      platform: "node",
      level: "error",
      environment: env("VERCEL_ENV") || "development",
      release: env("VERCEL_GIT_COMMIT_SHA") || undefined,
      transaction: where,
      tags: { where },
      exception: { values: [{ type: err?.name || "Error", value, stacktrace: stacktrace.length ? { frames: stacktrace } : undefined }] },
    };
    const res = await fetch(`${protocol}//${host}/api${pathname}/envelope/?sentry_key=${key}&sentry_version=7`, {
      method: "POST",
      headers: { "Content-Type": "application/x-sentry-envelope" },
      signal: AbortSignal.timeout(WAIT_MS),
      body: `${JSON.stringify({ event_id: id, sent_at: new Date(now).toISOString() })}\n{"type":"event"}\n${JSON.stringify(event)}\n`,
    });
    if (!res.ok) throw new Error(`Sentry ${res.status}`);
    return true;
  } catch (failure) {
    console.error("sentry:", failure.message);
    return false;
  }
}

/** Wraps a function entry point so a crash nothing else caught is still recorded. */
export const guard = (where, handler) => async (...args) => {
  try {
    return await handler(...args);
  } catch (err) {
    await captureError(where, err);
    throw err;
  }
};

// Sends server errors to Sentry. No dependencies: one fetch to Sentry's envelope endpoint.
// Does nothing unless SENTRY_DSN is set. Never throws, and never holds a request for more than 2s.
// No request bodies, headers, addresses or link tokens are sent: only where, what and the stack.
import { randomUUID } from "node:crypto";
import { env } from "./core.js";

export const WAIT_MS = 2000;
// The same error from the same place is sent once a minute per running instance, so a database
// outage can't use up the Sentry quota. Kept in memory: it must work when the database is down.
export const QUIET_MS = 60_000;
const sent = new Map();

/** Text with anything personal or secret taken out. Database errors can quote the row that failed. */
export function scrub(value) {
  return String(value ?? "")
    .replace(/"(details|hint)"\s*:\s*"(?:\\.|[^"\\])*("|$)/g, '"$1":"[removed]"')
    .replace(/Failing row contains.*/gs, "Failing row [removed]")
    .replace(/(invalid input (?:syntax|value) for [^:]*:).*/gs, "$1 [removed]")
    .replace(/[^\s"'<>()=,;:]+(@|%40)[^\s"'<>()=,;]+/g, "[email]")
    .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, "[token]")
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "[id]")
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, "[ip]")
    .slice(0, 300);
}

// Sentry wants the oldest call first.
function frames(err) {
  const stack = String(err?.stack ?? "");
  const message = String(err?.message ?? "");
  const calls = stack.slice(message ? stack.indexOf(message) + message.length : 0);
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

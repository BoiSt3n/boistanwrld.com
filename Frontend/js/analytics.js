/**
 * BOI ST#N — Analytics Tracking Utility
 * File: js/analytics.js
 */

// Fields the backend stores as their own columns. Anything else a caller
// passes (letterNumber, songTitle, platform, scrollDepth, ...) is folded into
// `meta` so it is kept instead of being silently dropped by validation.
const TOP_LEVEL_FIELDS = new Set([
  "type",
  "path",
  "entity",
  "entityId",
  "referrer",
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "sessionId",
  "visitorHash",
  "duration",
  "meta",
]);

export function trackBoiEvent(nameOrPayload, params = {}) {
  // `??` not `||`: in production BOI_API_BASE_URL is "" (same origin).
  const API_BASE_URL = window.BOI_API_BASE_URL ?? "http://localhost:4000";
  const raw =
    typeof nameOrPayload === "string"
      ? { type: nameOrPayload, ...params }
      : { ...nameOrPayload };

  const payload = {};
  const extra = {};
  for (const [key, value] of Object.entries(raw)) {
    if (value === undefined) continue;
    if (TOP_LEVEL_FIELDS.has(key)) payload[key] = value;
    else extra[key] = value;
  }
  if (Object.keys(extra).length) {
    payload.meta = { ...(payload.meta || {}), ...extra };
  }

  const body = JSON.stringify({
    path: window.location.pathname + window.location.hash,
    referrer: document.referrer || undefined,
    ...payload,
  });

  const url = `${API_BASE_URL}/api/analytics/event`;

  // sendBeacon sends the body as text/plain; the backend's analytics routes
  // accept text/plain and parse it as JSON. Fall back to fetch if the
  // browser refuses to queue the beacon.
  if (navigator.sendBeacon && navigator.sendBeacon(url, body)) {
    return;
  }

  fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    keepalive: true,
  }).catch(() => undefined);
}

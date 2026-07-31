/**
 * BOI ST#N — Analytics Tracking Utility
 * File: js/analytics.js
 */

export function trackBoiEvent(nameOrPayload, params = {}) {
  const API_BASE_URL = window.BOI_API_BASE_URL || "http://localhost:4000";
  let payload = {};
  if (typeof nameOrPayload === "string") {
    payload = { type: nameOrPayload, ...params };
  } else {
    payload = nameOrPayload;
  }
  const body = JSON.stringify({
    path: window.location.pathname + window.location.hash,
    referrer: document.referrer || undefined,
    ...payload,
  });

  if (navigator.sendBeacon) {
    navigator.sendBeacon(`${API_BASE_URL}/api/analytics/event`, body);
    return;
  }

  fetch(`${API_BASE_URL}/api/analytics/event`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    keepalive: true,
  }).catch(() => undefined);
}

const API_BASE_URL = window.BOI_API_BASE_URL || "http://localhost:4000";

export async function fetchBoiHome() {
  const response = await fetch(`${API_BASE_URL}/api/public/home`, {
    headers: { Accept: "application/json" },
  });
  if (!response.ok) throw new Error("Unable to load BOI ST#N home content");
  return response.json();
}

export async function fetchBoiPlatforms() {
  const response = await fetch(`${API_BASE_URL}/api/public/platforms`, {
    headers: { Accept: "application/json" },
  });
  if (!response.ok) throw new Error("Unable to load BOI ST#N platform links");
  return response.json();
}

export function trackBoiEvent(payload) {
  const body = JSON.stringify({
    path: window.location.pathname,
    referrer: document.referrer || undefined,
    ...payload,
  });

  if (navigator.sendBeacon) {
    navigator.sendBeacon(`${API_BASE_URL}/api/analytics/events`, body);
    return;
  }

  fetch(`${API_BASE_URL}/api/analytics/events`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    keepalive: true,
  }).catch(() => undefined);
}

// The admin page calls this right after a successful sign-in, so the official inbox hears about it.
// Admin only (same check as the mailing function). POST { how: "code" | "remembered" }.
import { adminFrom } from "../_lib/admin.js";
import { allow, clientIp, json } from "../_lib/core.js";
import { notifyAdmin, reportError } from "../_lib/notify.js";
import { sessionAlert } from "../_lib/session-alert.js";
import { guard } from "../_lib/sentry.js";

const HOW = {
  code: "New or unrecognised device: the authenticator code was entered",
  remembered: "Remembered device: password only, no code needed",
};

/** "iPhone, Safari" style summary from the browser's own description. Plain text, short. */
function deviceName(ua = "") {
  const os = /iPhone|iPad/.test(ua) ? "iPhone/iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows"
    : /Mac OS X|Macintosh/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "unknown device";
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /Chrome\/|CriOS/.test(ua) ? "Chrome"
    : /Firefox\/|FxiOS/.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "unknown browser";
  return `${os}, ${browser}`;
}

const place = (v) => { try { return decodeURIComponent(v || ""); } catch { return ""; } };

async function handlePOST(request) {
  // The database's call (/api/admin/session-alert) carries a shared secret instead of an admin token.
  if (request.headers.has("x-hook-secret")) return sessionAlert(request);
  try {
    const admin = await adminFrom(request);
    if (!admin) return json({ error: "unauthorized" }, 401);
    // An admin who signs in and out a lot is fine; a loop is not.
    if (!(await allow(`signin-alert:${admin.id}`, 20, 3600))) return json({ ok: true });
    let how = "code";
    try { how = (await request.json())?.how === "remembered" ? "remembered" : "code"; } catch { /* default */ }
    const city = place(request.headers.get("x-vercel-ip-city"));
    const country = request.headers.get("x-vercel-ip-country") || "";
    await notifyAdmin(
      how === "code" ? "Admin sign-in: new device" : "Admin sign-in",
      [
        ["Account", admin.email],
        ["How", HOW[how]],
        ["Device", deviceName(request.headers.get("user-agent") || "")],
        ["Near", [city, /^[A-Z]{2}$/.test(country) ? country : ""].filter(Boolean).join(", ")],
        ["Network address", clientIp(request)],
        ["Not you?", "Open /admin, press Forget all devices, then reset your password."],
      ],
    );
    return json({ ok: true });
  } catch (err) {
    console.error("signin-alert:", err.message);
    await reportError("signin-alert", err);
    return json({ error: "unavailable" }, 502);
  }
}

export const POST = guard("admin/signin-alert", handlePOST);

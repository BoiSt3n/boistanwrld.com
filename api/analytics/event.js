// Visit tracking. Stores what the privacy page lists and nothing more: no IP, no visitor id.
// Always answers 204 so a tracking hiccup never shows up for a visitor.
import { clip, allow, db, ipKey, plain } from "../_lib/core.js";
import { captureError, guard } from "../_lib/sentry.js";

const TYPES = new Set([
  "PAGE_VIEW", "STREAM_CLICK", "SOCIAL_CLICK", "SHARE",
  "FAN_SIGNUP", "VIDEO_PLAY", "EVENT_INTEREST", "BOOKING_REQUEST", "PRESS_KIT_DOWNLOAD",
]);
const DEVICES = new Set(["phone", "tablet", "desktop"]);

const done = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
const text = (v, max) => clip(plain(v).trim(), max) || null;

function referrerHost(value, ownHost) {
  try {
    const host = new URL(value).hostname.replace(/^www\./, "");
    return host && host !== ownHost ? host.slice(0, 120) : null;
  } catch {
    return null;
  }
}

/** Vercel sends the city URL-encoded ("Port%20Harcourt"). */
function cityName(value) {
  try {
    return text(decodeURIComponent(value || ""), 80);
  } catch {
    return null;
  }
}

/** Keeps a few short flat values (platform, list, page...) and drops anything else. */
function smallMeta(meta) {
  if (!meta || typeof meta !== "object" || Array.isArray(meta)) return null;
  const out = {};
  for (const [k, v] of Object.entries(meta).slice(0, 8)) {
    if (!/^[a-zA-Z]{1,24}$/.test(k) || k === "device") continue;
    if (typeof v === "string") out[k] = clip(plain(v), 80);
    else if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
    else if (typeof v === "boolean") out[k] = v;
  }
  return Object.keys(out).length ? out : null;
}

const insert = (body) => db("site_events", { method: "POST", body, prefer: "return=minimal" });

// If the database doesn't have the city column yet, the visit still counts.
async function record(row) {
  try {
    await insert(row);
  } catch (err) {
    if (!row.city || !/city/.test(err.message)) throw err;
    const { city, ...rest } = row;
    await insert(rest);
  }
}

async function handlePOST(request) {
  // Browsers say where a request comes from. Events posted from other websites are dropped.
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return done();
  let input;
  try {
    const raw = await request.text(); // sendBeacon posts text/plain, fetch posts JSON
    if (raw.length > 2000) return done();
    input = JSON.parse(raw);
  } catch {
    return done();
  }
  if (!TYPES.has(input?.type)) return done();

  const ownHost = new URL(request.url).hostname.replace(/^www\./, "");
  const device = input.meta?.device;
  const country = request.headers.get("x-vercel-ip-country");
  const row = {
    type: input.type,
    path: text(input.path, 200),
    referrer: referrerHost(input.referrer, ownHost),
    device: DEVICES.has(device) ? device : null,
    country: /^[A-Z]{2}$/.test(country || "") ? country : null,
    entity: text(input.entity, 32),
    entity_id: ["string", "number"].includes(typeof input.entityId) ? text(String(input.entityId), 64) : null,
    meta: smallMeta(input.meta),
  };
  const city = cityName(request.headers.get("x-vercel-ip-city"));

  try {
    const within =
      (await allow(`ev:ip:${ipKey(request)}`, 60, 600)) &&
      (await allow("ev:all", 3000, 3600));
    if (within) await record(city ? { ...row, city } : row);
  } catch (err) {
    console.error("analytics:", err.message);
    await captureError("analytics/event", err);
  }
  return done();
}

export const POST = guard("analytics/event", handlePOST);

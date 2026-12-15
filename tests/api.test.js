import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import * as letters from "../api/letters.js";
import * as subscribe from "../api/subscribe.js";
import * as confirm from "../api/confirm.js";
import * as unsubscribe from "../api/unsubscribe.js";
import * as config from "../api/config.js";
import * as analytics from "../api/analytics/event.js";

let people, sent, calls, resendStatus, limited;

beforeEach(() => {
  Object.assign(process.env, {
    SUPABASE_URL: "https://db.test", SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x",
    SUPABASE_SECRET_KEY: "sb_secret_x", RESEND_API_KEY: "re_x",
    EMAIL_FROM: "BOI <a@b.test>", SITE_URL: "https://site.test/",
  });
  people = new Map(); sent = []; calls = []; resendStatus = 200; limited = false;
  console.error = () => {};
});

// A tiny stand-in for Supabase REST and Resend.
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url);
  const body = init.body ? JSON.parse(init.body) : undefined;
  calls.push({ u, init, body });
  if (u.host === "api.resend.com") {
    if (resendStatus === 200) sent.push(body);
    return Response.json({}, { status: resendStatus });
  }
  if (u.pathname.endsWith("/rpc/rate_hit")) return Response.json(!limited);
  if (u.pathname.endsWith("/site_events")) return new Response(null, { status: 201 });
  if (u.pathname.endsWith("/letters")) {
    return Response.json([{ number: 201, title: null, body: "<b>x</b>", category: "love", featured: false, letter_categories: { name: "Love" } }]);
  }
  const eq = (k) => u.searchParams.get(k)?.replace("eq.", "");
  const match = [...people.values()].filter((p) =>
    (!eq("email") || p.email === eq("email")) && (!eq("token") || p.token === eq("token")) &&
    (!u.searchParams.get("status") || u.searchParams.get("status").includes(p.status)));
  if (init.method === "POST") {
    if (!people.has(body.email)) people.set(body.email, { ...body, status: "pending", token: randomUUID() });
    return new Response(null, { status: 201 });
  }
  if (init.method === "PATCH") match.forEach((p) => Object.assign(p, body));
  return Response.json(match);
};

const join = (email, extra = {}) =>
  subscribe.POST(new Request("https://site.test/api/subscribe", {
    method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": "1.2.3.4" },
    body: JSON.stringify({ email, honeypot: "", ...extra }),
  }));
const link = (name, token, init) => new Request(`https://site.test/api/${name}?token=${token}`, init);
const formPost = (name, token, fields = {}) =>
  link(name, token, { method: "POST", body: new URLSearchParams(fields) });

test("letters: asks only for released ones and keeps the site's shape", async () => {
  const res = await letters.GET();
  assert.deepEqual(await res.json(), [{ id: 201, theme: "love", themeName: "Love", letter: "<b>x</b>", title: null, featured: false }]);
  assert.equal(calls[0].u.searchParams.get("status"), "in.(published,scheduled)");
  assert.match(calls[0].u.searchParams.get("publish_at"), /^lte\./);
  assert.match(res.headers.get("cache-control"), /s-maxage=60/);
});

test("subscribe: same email twice keeps one row and replies the same", async () => {
  const a = await join("A@b.co"), b = await join("a@b.co ");
  assert.equal(a.status, 200);
  assert.deepEqual(await a.json(), await b.json());
  assert.equal(people.size, 1);
  assert.match(sent[0].text, /https:\/\/site\.test\/api\/confirm\?token=/);
  people.get("a@b.co").status = "confirmed";
  assert.deepEqual(await (await join("a@b.co")).json(), { ok: true });
  assert.equal(sent.length, 2);
});

test("subscribe: email missing or failing is an error, never success", async () => {
  resendStatus = 403;
  assert.equal((await join("a@b.co")).status, 502);
  delete process.env.RESEND_API_KEY;
  assert.equal((await join("c@b.co")).status, 503);
});

test("subscribe: rejects bad input, bots and floods", async () => {
  assert.equal((await join("nope")).status, 400);
  assert.equal((await join("a@b.co", { honeypot: "x" })).status, 200);
  assert.equal(people.size, 0);
  limited = true;
  assert.equal((await join("a@b.co")).status, 429);
  assert.equal(sent.length, 0);
});

test("confirm: opening the link changes nothing, the button confirms", async () => {
  await join("a@b.co");
  const p = people.get("a@b.co");
  assert.equal((await confirm.GET(link("confirm", p.token))).status, 200);
  assert.equal(p.status, "pending");
  await confirm.POST(formPost("confirm", p.token, { wants_shows: "on", city: " Lagos " }));
  assert.equal(p.status, "confirmed");
  assert.deepEqual([p.wants_letters, p.wants_shows, p.city, p.country], [false, true, "Lagos", null]);
});

test("unsubscribe: GET changes nothing, POST does, old confirm link can't undo it", async () => {
  await join("a@b.co");
  const p = people.get("a@b.co");
  unsubscribe.GET(link("unsubscribe", p.token));
  assert.equal(p.status, "pending");
  await unsubscribe.POST(formPost("unsubscribe", p.token));
  assert.equal(p.status, "unsubscribed");
  assert.equal((await confirm.POST(formPost("confirm", p.token))).status, 404);
  await join("a@b.co");
  assert.equal(p.status, "pending");
});

test("bad tokens are refused without touching the database", async () => {
  for (const fn of [confirm.GET, confirm.POST, unsubscribe.GET, unsubscribe.POST]) {
    assert.equal((await fn(link("x", "1'or'1", { method: "POST" }))).status, 404);
  }
  assert.equal(calls.length, 0);
});

test("config: never exposes the secret key", async () => {
  assert.deepEqual(await config.GET().json(), { url: "https://db.test", key: "sb_publishable_x" });
});

const track = (payload, headers = {}) =>
  analytics.POST(new Request("https://boistanwrld.com/api/analytics/event", {
    method: "POST", headers: { "Content-Type": "text/plain", "x-forwarded-for": "1.2.3.4", ...headers },
    body: typeof payload === "string" ? payload : JSON.stringify(payload),
  }));
const stored = () => calls.filter((c) => c.u.pathname.endsWith("/site_events")).map((c) => c.body);

test("analytics: keeps only what the privacy page lists", async () => {
  const res = await track({
    type: "STREAM_CLICK", path: "/#music", referrer: "https://www.instagram.com/p/abc",
    entity: "Release", entityId: 7, sessionId: "s1", visitorHash: "v1",
    meta: { platform: "spotify", device: "phone", nested: { a: 1 }, "bad key": "x" },
  }, { "x-vercel-ip-country": "NG" });
  assert.equal(res.status, 204);
  assert.deepEqual(stored(), [{
    type: "STREAM_CLICK", path: "/#music", referrer: "instagram.com", device: "phone",
    country: "NG", entity: "Release", entity_id: "7", meta: { platform: "spotify" },
  }]);
  assert.ok(!JSON.stringify(stored()).includes("1.2.3.4"));
});

test("analytics: ignores junk, unknown events, own-site referrers and floods", async () => {
  for (const bad of ["not json", { type: "DROP_TABLE" }, "x".repeat(3000)]) {
    assert.equal((await track(bad)).status, 204);
  }
  assert.equal(stored().length, 0);
  await track({ type: "PAGE_VIEW", referrer: "https://boistanwrld.com/privacy", meta: { device: "fridge" } });
  assert.deepEqual([stored()[0].referrer, stored()[0].device], [null, null]);
  limited = true;
  await track({ type: "PAGE_VIEW" });
  assert.equal(stored().length, 1);
});

test("analytics: events posted from other websites are dropped; this site's own and older browsers' are kept", async () => {
  await track({ type: "PAGE_VIEW" }, { "sec-fetch-site": "cross-site" });
  await track({ type: "PAGE_VIEW" }, { "sec-fetch-site": "same-site" });
  assert.equal(stored().length, 0);
  await track({ type: "PAGE_VIEW" }, { "sec-fetch-site": "same-origin" });
  await track({ type: "PAGE_VIEW" });
  assert.equal(stored().length, 2);
});

test("rate limits: an IPv6 /64 counts as one visitor, and the stored code is keyed, not a plain hash of the address", async () => {
  const { network, ipKey, hash } = await import("../api/_lib/core.js");
  assert.equal(network("2001:db8:abcd:12:1:2:3:4"), "2001:db8:abcd:12::/64");
  assert.equal(network("2001:db8::1"), "2001:db8:0:0::/64");
  assert.equal(network("2001:0db8:0000:0012::9"), "2001:db8:0:12::/64");
  assert.equal(network("1.2.3.4"), "1.2.3.4");
  const key = (ip) => ipKey(new Request("https://x.test", { headers: { "x-forwarded-for": ip } }));
  assert.equal(key("2001:db8:abcd:12::1"), key("2001:db8:abcd:12:ffff::9"));
  assert.notEqual(key("2001:db8:abcd:12::1"), key("2001:db8:abcd:13::1"));
  assert.notEqual(key("1.2.3.4"), hash("1.2.3.4"));
  process.env.SUPABASE_SECRET_KEY = "another";
  assert.notEqual(key("1.2.3.4"), (process.env.SUPABASE_SECRET_KEY = "sb_secret_x", key("1.2.3.4")));
});

test("signup: caps fit a small email plan: per visitor, per address per day, per hour and per day overall", async () => {
  await join("cap@b.co");
  const asks = calls.filter((c) => c.u.pathname.endsWith("/rpc/rate_hit")).map((c) => [c.body.p_key.split(":").slice(0, 2).join(":"), c.body.p_max, c.body.p_seconds]);
  assert.deepEqual(asks, [["sub:ip", 5, 3600], ["sub:to", 2, 86400], ["sub:all", 30, 3600], ["sub:day", 80, 86400]]);
});

/* ---------- Break tests (Dec 2026) ---------- */
test("subscribe: a NUL or control character in the city is dropped, not a failed sign-up", async () => {
  const res = await join("nul@b.co", { city: "Lagos\u0000\u0007" });
  assert.equal(res.status, 200);
  assert.equal(people.get("nul@b.co").city, "Lagos");
});

test("subscribe: a city of only invisible characters is left empty", async () => {
  await join("z@b.co", { city: "\u200B\uFEFF" });
  assert.equal(people.get("z@b.co").city, undefined);
});

test("subscribe: a double tap keeps one row", async () => {
  await Promise.all([join("tap@b.co"), join("tap@b.co")]);
  assert.equal(people.size, 1);
});

test("confirm: script in a city is shown as text and NULs are dropped on save", async () => {
  await join("x@b.co", { city: `"><script>alert(1)</script>` });
  const { token } = people.get("x@b.co");
  const html = await (await confirm.GET(link("confirm", token))).text();
  assert.doesNotMatch(html, /<script>alert/);
  await confirm.POST(formPost("confirm", token, { city: "Abuja\u0000", country: "\u200B" }));
  assert.equal(people.get("x@b.co").city, "Abuja");
  assert.equal(people.get("x@b.co").country, null);
});

import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import * as letters from "../api/letters.js";
import * as subscribe from "../api/subscribe.js";
import * as confirm from "../api/confirm.js";
import * as unsubscribe from "../api/unsubscribe.js";
import * as config from "../api/config.js";
import * as analytics from "../api/analytics/event.js";
import { useMailLookup } from "../api/_lib/email-check.js";

let people, sent, calls, resendStatus, limited;

beforeEach(() => {
  Object.assign(process.env, {
    SUPABASE_URL: "https://db.test", SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x",
    SUPABASE_SECRET_KEY: "sb_secret_x", RESEND_API_KEY: "re_x",
    EMAIL_FROM: "BOI <a@b.test>", SITE_URL: "https://site.test/",
  });
  people = new Map(); sent = []; calls = []; resendStatus = 200; limited = false;
  console.error = () => {};
  useMailLookup(async (domain) => !domain.startsWith("nomail"));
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
  assert.equal(sent.filter((m) => /Confirm your place/.test(m.subject)).length, 2);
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

test("subscribe: a typo'd, throwaway or mail-less address saves nothing, sends nothing, uses no try", async () => {
  const typo = await join("Maijhenie@GMSIL.com");
  assert.equal(typo.status, 400);
  assert.deepEqual(await typo.json(), { error: "email", reason: "typo", suggest: "maijhenie@gmail.com" });
  assert.deepEqual(await (await join("a@mailinator.com")).json(), { error: "email", reason: "throwaway" });
  assert.equal(calls.length, 0, "the instant checks touch nothing");
  assert.deepEqual(await (await join("a@nomail-here.co")).json(), { error: "email", reason: "no_mail" });
  // Only the lookup cap was asked; no sign-up try was used.
  assert.deepEqual(calls.map((c) => c.body?.p_key.split(":").slice(0, 2).join(":")), ["mail:ip"]);
  assert.equal(people.size, 0);
  assert.equal(sent.length, 0);
});

test("subscribe: too many lookups from one visitor get 429 before any DNS or sign-up", async () => {
  limited = true;
  let asked = 0;
  useMailLookup(async () => { asked++; return true; });
  assert.equal((await join("a@venue.ng")).status, 429);
  assert.equal(asked, 0);
  assert.equal(people.size, 0);
});

test("subscribe: signing up again gives a fresh week; an old unsubscribe date is kept until they confirm", async () => {
  await join("a@b.co");
  const p = people.get("a@b.co");
  p.consent_at = "2026-01-01T00:00:00Z";
  await join("a@b.co");
  assert.notEqual(p.consent_at, "2026-01-01T00:00:00Z");
  Object.assign(p, { status: "unsubscribed", unsubscribed_at: "2026-02-01T00:00:00Z" });
  await join("a@b.co");
  assert.deepEqual([p.status, p.unsubscribed_at], ["pending", "2026-02-01T00:00:00Z"]);
  await confirm.POST(formPost("confirm", p.token, { wants_letters: "on" }));
  assert.deepEqual([p.status, p.unsubscribed_at], ["confirmed", null]);
  // A confirmed fan typing their address again changes nothing.
  p.consent_at = "kept";
  await join("a@b.co");
  assert.deepEqual([p.status, p.consent_at], ["confirmed", "kept"]);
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

test("signup: caps fit a small email plan: per visitor per hour and per day, per address per day, per hour and per day overall", async () => {
  const asks = () => calls.filter((c) => c.u.pathname.endsWith("/rpc/rate_hit")).map((c) => [c.body.p_key.split(":").slice(0, 2).join(":"), c.body.p_max, c.body.p_seconds]);
  await join("cap@gmail.com");
  // The last ask is the alert's own daily share (notify.js), after the fan's email has gone.
  assert.deepEqual(asks(), [["sub:ip", 5, 3600], ["sub:ipday", 8, 86400], ["sub:to", 2, 86400], ["sub:all", 30, 3600], ["sub:day", 70, 86400], ["notify:routine", 10, 86400]]);
  // A domain that needs a DNS lookup has its own, roomier cap first, keyed like the others.
  calls = [];
  await join("cap@b.co");
  assert.deepEqual(asks()[0], ["mail:ip", 20, 3600]);
  assert.ok(!calls[0].body.p_key.includes("1.2.3.4"), "the IP is hashed");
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

const alerts = () => sent.filter((m) => / \| boistanwrld\.com$/.test(m.subject));

test("alerts: every sign-up, confirmation and unsubscribe emails the official inbox", async () => {
  await join("fan@b.co", { city: "Enugu" });
  assert.equal(alerts().length, 1);
  assert.deepEqual(alerts()[0].to, ["boistnofficial@gmail.com"]);
  assert.match(alerts()[0].subject, /^New sign-up with a city request/);
  assert.match(alerts()[0].text, /Email: fan@b\.co/);
  assert.match(alerts()[0].text, /City: Enugu/);
  const p = people.get("fan@b.co");
  await confirm.POST(formPost("confirm", p.token, { wants_letters: "on" }));
  assert.equal(alerts().length, 2);
  assert.match(alerts()[1].subject, /^Sign-up confirmed/);
  // Saving preferences again once confirmed is not a new event.
  await confirm.POST(formPost("confirm", p.token, { wants_music: "on" }));
  assert.equal(alerts().length, 2);
  await unsubscribe.POST(formPost("unsubscribe", p.token));
  assert.equal(alerts().length, 3);
  assert.match(alerts()[2].text, /fan@b\.co/);
});

test("alerts: ADMIN_ALERT_EMAIL overrides the inbox, and a script in a city is escaped", async () => {
  process.env.ADMIN_ALERT_EMAIL = "other@b.test";
  try {
    await join("fan@b.co", { city: "<script>alert(1)</script>" });
    assert.deepEqual(alerts()[0].to, ["other@b.test"]);
    assert.ok(!alerts()[0].html.includes("<script>"));
    assert.match(alerts()[0].html, /&lt;script&gt;/);
  } finally {
    delete process.env.ADMIN_ALERT_EMAIL;
  }
});

test("alerts: a failing alert never breaks the visitor's sign-up", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const body = init?.body ? JSON.parse(init.body) : {};
    if (new URL(url).host === "api.resend.com" && / \| boistanwrld\.com$/.test(body.subject || "")) throw new Error("boom");
    return real(url, init);
  };
  try {
    const res = await join("fan@b.co");
    assert.equal(res.status, 200);
    assert.equal(people.size, 1);
  } finally {
    globalThis.fetch = real;
  }
});

test("alerts: routine alerts have their own small daily share, so they can't use up the fans' emails", async () => {
  const real = globalThis.fetch;
  let routineLeft = 1;
  globalThis.fetch = async (url, init) => {
    const body = init?.body ? JSON.parse(init.body) : {};
    if (new URL(url).pathname.endsWith("/rpc/rate_hit") && body.p_key === "notify:routine") {
      calls.push({ u: new URL(url), init, body });
      return Response.json(routineLeft-- > 0);
    }
    return real(url, init);
  };
  try {
    await join("one@b.co");
    await join("two@b.co");
    // Both fans got their confirmation email; only the first sign-up was announced.
    assert.equal(sent.filter((m) => /Confirm your place/.test(m.subject)).length, 2);
    assert.equal(alerts().length, 1);
    assert.match(alerts()[0].text, /one@b\.co/);
    // Once the share is used up, confirmations and unsubscribes still work, just without an alert.
    const p = people.get("two@b.co");
    assert.equal((await confirm.POST(formPost("confirm", p.token, { wants_letters: "on" }))).status, 200);
    assert.equal(p.status, "confirmed");
    assert.equal((await unsubscribe.POST(formPost("unsubscribe", p.token))).status, 200);
    assert.equal(alerts().length, 1);
  } finally {
    globalThis.fetch = real;
  }
});

test("alerts: a slow email service holds up a fan's sign-up reply by at most a few seconds", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const body = init?.body ? JSON.parse(init.body) : {};
    // The confirmation goes out; the inbox alert hangs until its time limit gives up on it.
    if (new URL(url).host === "api.resend.com" && !/Confirm your place/.test(body.subject || "")) {
      return new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(init.signal.reason)));
    }
    return real(url, init);
  };
  const keepAlive = setTimeout(() => {}, 10_000);
  try {
    const t = Date.now();
    const res = await join("slow@b.co");
    const took = Date.now() - t;
    assert.equal(res.status, 200);
    assert.equal(sent.filter((m) => /Confirm your place/.test(m.subject)).length, 1);
    assert.ok(took >= 2000 && took < 4000, `reply took ${took} ms`);
  } finally {
    clearTimeout(keepAlive);
    globalThis.fetch = real;
  }
});

test("unsubscribe: pressing it again keeps the first date, still says you're out, and doesn't alert twice", async () => {
  await join("fan@b.co");
  const p = people.get("fan@b.co");
  assert.equal((await unsubscribe.POST(formPost("unsubscribe", p.token))).status, 200);
  const first = p.unsubscribed_at;
  const before = alerts().length;
  await new Promise((r) => setTimeout(r, 5));
  const again = await unsubscribe.POST(formPost("unsubscribe", p.token));
  assert.equal(again.status, 200);
  assert.match(await again.text(), /You're unsubscribed/);
  assert.equal(p.unsubscribed_at, first);
  assert.equal(alerts().length, before);
  // A token nobody has is still a bad link.
  assert.equal((await unsubscribe.POST(formPost("unsubscribe", randomUUID()))).status, 404);
});

test("confirm: a POST that isn't a form is refused quietly, with no error email", async () => {
  await join("a@b.co");
  const { token } = people.get("a@b.co");
  sent = [];
  for (const init of [{ method: "POST" }, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }]) {
    assert.equal((await confirm.POST(link("confirm", token, init))).status, 400);
  }
  assert.equal(people.get("a@b.co").status, "pending");
  assert.equal(sent.length, 0);
});

test("confirm: opening the link again shows the choices already made, so Confirm doesn't undo them", async () => {
  await join("a@b.co");
  const p = people.get("a@b.co");
  const ticked = async () => [...(await (await confirm.GET(link("confirm", p.token))).text()).matchAll(/name="(wants_\w+)" checked/g)].map((m) => m[1]);
  assert.equal((await ticked()).length, 4); // a new sign-up starts with everything ticked
  await confirm.POST(formPost("confirm", p.token, { wants_letters: "on" }));
  assert.deepEqual(await ticked(), ["wants_letters"]);
});

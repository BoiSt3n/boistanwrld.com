// Audit of 1 Jan 2027: sign-up, booking, visit tracking and alerts.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { useMailLookup } from "../api/_lib/email-check.js";
import * as subscribe from "../api/subscribe.js";

let calls, resendStatus, person;
beforeEach(() => {
  Object.assign(process.env, {
    SUPABASE_URL: "https://db.test", SUPABASE_SECRET_KEY: "sb_secret_x",
    RESEND_API_KEY: "re_x", EMAIL_FROM: "BOI <a@b.test>", SITE_URL: "https://site.test/",
  });
  calls = []; resendStatus = 200; person = { status: "pending", token: "t", city: "Abuja" };
  console.error = () => {};
  useMailLookup(async () => true);
});

let rows = [], stored = new Map(), failInsert = false, holdInsert = null;

globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url);
  const body = init.body ? JSON.parse(init.body) : undefined;
  calls.push({ u, init, body });
  if (u.host === "api.resend.com") return Response.json({}, { status: resendStatus });
  const path = u.pathname.replace("/rest/v1/", "");
  if (path === "rpc/rate_hit") {
    const hits = (stored.get(body.p_key) ?? 0) + 1;
    stored.set(body.p_key, hits);
    return Response.json(hits <= body.p_max);
  }
  if (path === "rate_limits") {
    const key = u.searchParams.get("key").replace(/^eq\./, "");
    if (init.method === "DELETE") { stored.delete(key); return new Response(null, { status: 204 }); }
    return Response.json(stored.has(key) ? [{ key }] : []);
  }
  if (path === "booking_requests") {
    if (holdInsert) await holdInsert;
    if (failInsert) return Response.json({ message: "down" }, { status: 500 });
    rows.push(body);
    return new Response(null, { status: 201 });
  }
  if (path === "subscribers") return init.method === "GET" ? Response.json([person]) : new Response(null, { status: 201 });
  if (path === "site_events") return new Response(null, { status: 201 });
  throw new Error(`unexpected ${path}`);
};

const req = (name, body, ip = "9.9.9.9") => new Request(`https://site.test/api/${name}`, {
  method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": ip }, body: JSON.stringify(body),
});
const join = (email, extra = {}) => subscribe.POST(req("subscribe", { email, honeypot: "", ...extra }));

test("a confirmation email that fails doesn't use up the fan's two tries", async () => {
  stored = new Map();
  resendStatus = 500;
  assert.equal((await join("fan@venue.com")).status, 502);
  assert.equal((await join("fan@venue.com")).status, 502);
  resendStatus = 200;
  assert.equal((await join("fan@venue.com")).status, 200);
});

test("junk objects in a public POST are refused, not a crash", async () => {
  const { POST: track } = await import("../api/analytics/event.js");
  stored = new Map();
  const junk = { toString: 1, valueOf: 1 };
  assert.equal((await track(req("analytics/event", { type: "PAGE_VIEW", entityId: junk }))).status, 204);
  assert.equal((await book(req("book", { ...show, kind: junk }))).status, 400);
  assert.equal((await book(req("book", { ...show, kind: ["show"] }))).status, 400);
});

test("the sign-up alert names the saved city, not one typed over it", async () => {
  stored = new Map(); calls = [];
  await join("fan@venue.com", { city: "Lagos" });
  const alert = calls.filter((c) => c.u.host === "api.resend.com").at(-1).body.text;
  assert.match(alert, /City: Abuja/);
  assert.doesNotMatch(alert, /Lagos\n/);
});

test("an alert refused as already sent isn't logged as a fault", async () => {
  const { notifyAdmin } = await import("../api/_lib/notify.js");
  stored = new Map(); resendStatus = 409;
  let logged = 0;
  console.error = () => { logged += 1; };
  assert.equal(await notifyAdmin("New sign-up", [], "signup/x"), false);
  assert.equal(logged, 0);
});

const { POST: book } = await import("../api/book.js");
const show = { kind: "show", name: "Ada", email: "ada@venue.com", message: "Play for us.", honeypot: "" };

test("a second send while the first is still saving isn't told it arrived", async () => {
  stored = new Map(); rows = []; failInsert = true;
  let release;
  holdInsert = new Promise((r) => (release = r));
  const first = book(req("book", show));
  await new Promise((r) => setTimeout(r, 20));
  const second = await book(req("book", show));
  assert.equal(second.status, 503);
  release();
  assert.equal((await first).status, 502);
  holdInsert = null; failInsert = false;
  assert.deepEqual(await (await book(req("book", show))).json(), { ok: true });
  assert.deepEqual(await (await book(req("book", show))).json(), { ok: true, repeat: true });
  assert.equal(rows.length, 1);
});

test("junk objects in a public POST are refused, not a crash", async () => {
  const { POST: track } = await import("../api/analytics/event.js");
  stored = new Map();
  const junk = { toString: 1, valueOf: 1 };
  assert.equal((await track(req("analytics/event", { type: "PAGE_VIEW", entityId: junk }))).status, 204);
  assert.equal((await book(req("book", { ...show, kind: junk }))).status, 400);
  assert.equal((await book(req("book", { ...show, kind: ["show"] }))).status, 400);
});

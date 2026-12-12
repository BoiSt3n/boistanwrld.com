import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import * as letters from "../api/letters.js";
import * as subscribe from "../api/subscribe.js";
import * as confirm from "../api/confirm.js";
import * as unsubscribe from "../api/unsubscribe.js";
import * as config from "../api/config.js";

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

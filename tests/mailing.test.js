import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import * as mailing from "../api/admin/mailing.js";

const ADMIN = randomUUID();
const MAILING = randomUUID();
// Shaped like a Supabase session token; "aal2" means the authenticator code was passed.
const jwt = (name, aal = "aal2") => `x.${Buffer.from(JSON.stringify({ name, aal })).toString("base64url")}.y`;
let state, batches, quotaAfter, failNextBatch;

beforeEach(() => {
  Object.assign(process.env, {
    SUPABASE_URL: "https://db.test", SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x",
    SUPABASE_SECRET_KEY: "sb_secret_x", RESEND_API_KEY: "re_x",
    EMAIL_FROM: "BOI <letters@site.test>", SITE_URL: "https://site.test/",
  });
  const person = (email, extra = {}) => ({ id: randomUUID(), email, token: randomUUID(), status: "confirmed", wants_letters: true, wants_shows: true, ...extra });
  state = {
    mailing: { id: MAILING, subject: "New letter", body: "Line one\nline two\n\n<script>x</script> & more", button_label: "Listen", button_url: "https://open.spotify.com/x", audience: "all", status: "draft", total: null, sent_count: 0 },
    people: [
      person("a@x.co"), person("b@x.co", { wants_shows: false }), person("c@x.co"),
      person("pending@x.co", { status: "pending" }), person("gone@x.co", { status: "unsubscribed" }),
    ],
    sends: new Map(),
    tokens: {
      [jwt("good")]: { id: ADMIN, email: "stan@x.co" },
      [jwt("good", "aal1")]: { id: ADMIN, email: "stan@x.co" },
      [jwt("other")]: { id: randomUUID(), email: "fan@x.co" },
    },
  };
  batches = []; quotaAfter = Infinity; failNextBatch = false;
  console.error = () => {};
});

const due = () => state.people.filter((p) => p.status === "confirmed" &&
  (state.mailing.audience === "all" || p[`wants_${state.mailing.audience}`]) && !state.sends.has(p.id));

globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url);
  const body = init.body ? JSON.parse(init.body) : undefined;
  if (u.host === "api.resend.com") {
    if (failNextBatch) { failNextBatch = false; return Response.json({ message: "boom" }, { status: 500 }); }
    const sentSoFar = batches.flat().length;
    if (sentSoFar + body.length > quotaAfter) return Response.json({ name: "daily_quota_exceeded" }, { status: 429 });
    batches.push(body);
    return Response.json({ data: body.map(() => ({ id: randomUUID() })) });
  }
  if (u.pathname === "/auth/v1/user") {
    const who = state.tokens[(init.headers.Authorization || "").replace("Bearer ", "")];
    return who ? Response.json(who) : Response.json({}, { status: 401 });
  }
  const path = u.pathname.replace("/rest/v1/", "");
  if (path === "rpc/am_admin") {
    // The database's rule: the admin, with the code passed or let in by a remembered device.
    if (globalThis.noAmAdmin) return Response.json({ code: "PGRST202" }, { status: 404 });
    const tok = (init.headers.Authorization || "").replace("Bearer ", "");
    const aal = JSON.parse(Buffer.from(tok.split(".")[1] || "", "base64url").toString() || "{}").aal;
    return Response.json(state.tokens[tok]?.id === ADMIN && (aal === "aal2" || !!state.trusted?.has(tok)));
  }
  if (path === "admins") return Response.json(u.searchParams.get("user_id") === `eq.${ADMIN}` ? [{ user_id: ADMIN }] : []);
  if (path === "rpc/rate_hit") return Response.json(true);
  if (path === "rpc/claim_mailing") {
    const m = state.mailing;
    if (!["draft", "paused"].includes(m.status)) return Response.json([]);
    m.status = "sending";
    return Response.json([{ ...m }]);
  }
  if (path === "rpc/mailing_recipient_count") {
    if (!globalThis.countRpc) throw new Error("function not found");
    globalThis.countCalls = (globalThis.countCalls || 0) + 1;
    return Response.json(due().length);
  }
  if (path === "rpc/mailing_recipients") (globalThis.recipientLimits ??= []).push(body.p_limit);
  if (path === "rpc/mailing_recipients") return Response.json(due().slice(0, body.p_limit).map(({ id, email, token }) => ({ id, email, token })));
  if (path === "mailing_sends" && globalThis.failRecord) { globalThis.failRecord--; return Response.json({}, { status: 503 }); }
  if (path === "mailing_sends") { body.forEach((r) => state.sends.set(r.subscriber_id, r)); return new Response(null, { status: 201 }); }
  if (path === "mailings") {
    if (init.method === "PATCH") { Object.assign(state.mailing, body); return new Response(null, { status: 204 }); }
    return Response.json(u.searchParams.get("id") === `eq.${state.mailing.id}` ? [{ ...state.mailing }] : []);
  }
  throw new Error(`unexpected ${path}`);
};

const post = (body, token = jwt("good")) =>
  mailing.POST(new Request("https://site.test/api/admin/mailing", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { "X-Admin-Token": token } : {}) },
    body: JSON.stringify(body),
  }));
const sentTo = () => batches.flat().map((e) => e.to[0]);

test("mailing: no token or a non-admin can't send anything", async () => {
  assert.equal((await post({ id: MAILING, action: "send" }, null)).status, 401);
  assert.equal((await post({ id: MAILING, action: "send" }, jwt("other"))).status, 401);
  assert.equal((await post({ id: MAILING, action: "send" }, "forged")).status, 401);
  assert.equal((await post({ id: "not-a-uuid", action: "send" })).status, 400);
  assert.equal(batches.length, 0);
  assert.equal(state.mailing.status, "draft");
});

test("mailing: an admin who hasn't passed the authenticator code can't send", async () => {
  for (const action of ["send", "test"]) {
    assert.equal((await post({ id: MAILING, action }, jwt("good", "aal1"))).status, 401);
  }
  assert.equal(batches.length, 0);
  assert.equal(state.mailing.status, "draft");
});

test("mailing: a session let in by a remembered device (no code this time) can send a test", async () => {
  state.trusted = new Set([jwt("good", "aal1")]);
  assert.equal((await post({ id: MAILING, action: "test" }, jwt("good", "aal1"))).status, 200);
  assert.deepEqual(sentTo(), ["stan@x.co"]);
});

test("mailing: if the database can't answer am_admin, nobody is let in", async () => {
  globalThis.noAmAdmin = true;
  try {
    assert.equal((await post({ id: MAILING, action: "test" })).status, 401);
    assert.equal(batches.length, 0);
  } finally { globalThis.noAmAdmin = false; }
});

test("mailing: a test goes only to the admin, marked [Test], and changes nothing", async () => {
  const res = await post({ id: MAILING, action: "test" });
  assert.equal(res.status, 200);
  assert.deepEqual(sentTo(), ["stan@x.co"]);
  assert.match(batches[0][0].subject, /^\[Test\] /);
  assert.equal(state.mailing.status, "draft");
  assert.equal(state.sends.size, 0);
});

test("mailing: goes only to confirmed people in the audience, each with their own unsubscribe link", async () => {
  state.mailing.audience = "shows";
  const res = await post({ id: MAILING, action: "send" });
  assert.deepEqual(await res.json(), { status: "sent", sent: 2, total: 2, reason: null });
  assert.deepEqual(sentTo().sort(), ["a@x.co", "c@x.co"]);
  for (const e of batches.flat()) {
    const p = state.people.find((x) => x.email === e.to[0]);
    assert.ok(e.text.includes(`https://site.test/api/unsubscribe?token=${p.token}`));
    assert.equal(e.headers["List-Unsubscribe"], `<https://site.test/api/unsubscribe?token=${p.token}>`);
  }
  assert.equal(state.mailing.status, "sent");
});

test("mailing: typed text is shown as text, never run as HTML", async () => {
  await post({ id: MAILING, action: "send" });
  const { html } = batches[0][0];
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("&lt;script&gt;x&lt;/script&gt; &amp; more"));
  assert.ok(html.includes("Line one<br>line two"));
  assert.ok(html.includes('href="https://open.spotify.com/x"'));
});

test("mailing: sending twice never sends to anyone twice", async () => {
  await post({ id: MAILING, action: "send" });
  const again = await post({ id: MAILING, action: "send" });
  assert.equal(again.status, 409);
  assert.equal(sentTo().length, 3);
});

test("mailing: pauses at the daily limit, then continues with only the rest", async () => {
  state.people.push(...Array.from({ length: 40 }, (_, i) => ({ id: randomUUID(), email: `p${i}@x.co`, token: randomUUID(), status: "confirmed", wants_letters: true })));
  quotaAfter = 25;
  const first = await (await post({ id: MAILING, action: "send" })).json();
  assert.deepEqual(first, { status: "paused", sent: 25, total: 43, reason: "quota" });
  quotaAfter = Infinity;
  const second = await (await post({ id: MAILING, action: "send" })).json();
  assert.deepEqual(second, { status: "sent", sent: 43, total: 43, reason: null });
  assert.equal(new Set(sentTo()).size, 43);
  assert.equal(sentTo().length, 43);
});

test("mailing: an error pauses it safely and nothing is marked as sent", async () => {
  failNextBatch = true;
  const res = await (await post({ id: MAILING, action: "send" })).json();
  assert.deepEqual(res, { status: "paused", sent: 0, total: 3, reason: "error" });
  assert.equal(state.sends.size, 0);
});

test("mailing: refuses a button link that isn't https", async () => {
  state.mailing.button_url = "javascript:alert(1)";
  assert.equal((await post({ id: MAILING, action: "send" })).status, 400);
  assert.equal(batches.length, 0);
});

test("mailing: a line break in the subject can't add email headers", async () => {
  state.mailing.subject = "Hi\r\nBcc: someone@x.co";
  await post({ id: MAILING, action: "send" });
  assert.equal(batches[0][0].subject, "Hi Bcc: someone@x.co");
});

test("send: counts recipients in the database when migration 0013 is there", async () => {
  globalThis.countRpc = true; globalThis.countCalls = 0;
  try {
    globalThis.recipientLimits = [];
    const res = await post({ id: MAILING, action: "send" });
    assert.equal(res.status, 200);
    assert.equal(state.mailing.total, (await res.json()).total);
    assert.equal(globalThis.countCalls, 1);
    assert.ok(globalThis.recipientLimits.every((n) => n <= 1000), "no longer loads everyone just to count");
  } finally { globalThis.countRpc = false; }
});

test("a dropped record of sent emails is retried, so nobody is emailed twice later", async () => {
  globalThis.failRecord = 1;
  const res = await post({ id: MAILING, action: "send" });
  assert.equal((await res.json()).status, "sent");
  assert.equal(state.sends.size, 3);
  assert.equal(batches.length, 1);
});

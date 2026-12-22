import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { captureError, guard, scrub } from "../api/_lib/sentry.js";
import { reportError } from "../api/_lib/notify.js";

const realFetch = globalThis.fetch;
const realError = console.error;
let calls;
beforeEach(() => {
  calls = [];
  console.error = () => {};
  process.env.SENTRY_DSN = "https://abc123@o1.ingest.us.sentry.io/42";
  globalThis.fetch = async (url, init) => { calls.push({ url, init }); return new Response("{}"); };
});
afterEach(() => {
  globalThis.fetch = realFetch;
  console.error = realError;
  delete process.env.SENTRY_DSN;
  delete process.env.RESEND_API_KEY;
  delete process.env.EMAIL_FROM;
});

const event = (call) => JSON.parse(call.init.body.split("\n")[2]);

test("sentry: sends where, what and the stack to the project's envelope address", async () => {
  assert.equal(await captureError("subscribe", new TypeError("boom")), true);
  assert.equal(calls[0].url, "https://o1.ingest.us.sentry.io/api/42/envelope/?sentry_key=abc123&sentry_version=7");
  const sent = event(calls[0]);
  assert.equal(sent.tags.where, "subscribe");
  assert.equal(sent.exception.values[0].type, "TypeError");
  assert.equal(sent.exception.values[0].value, "boom");
  assert.ok(sent.exception.values[0].stacktrace.frames.at(-1).filename.endsWith("sentry.test.js"));
});

test("sentry: does nothing without a DSN", async () => {
  delete process.env.SENTRY_DSN;
  assert.equal(await captureError("x", new Error("no dsn")), false);
  assert.equal(calls.length, 0);
});

test("sentry: addresses, tokens and failed rows never leave", () => {
  const text = scrub('Supabase 409: {"code":"23505","details":"Key (email)=(ada@example.com) exists","message":"fan@x.co 10.1.2.3 3f2b1c4d-1111-2222-3333-444455556666"}');
  assert.doesNotMatch(text, /ada|fan@|10\.1\.2\.3|3f2b1c4d/);
  assert.doesNotMatch(scrub('{"details":"Failing row contains (Ada, Lagos'), /Ada|Lagos/);
  assert.doesNotMatch(scrub('invalid input syntax for type integer: "my secret"'), /secret/);
});

test("sentry: truncated rows, keys and odd addresses never leave", () => {
  assert.doesNotMatch(scrub('{"details":"Key (name)=(Ada Obi said \\'), /Ada/);
  assert.doesNotMatch(scrub('Headers.append: "sb_secret_abc\ndef" is an invalid header value.'), /abc|def/);
  assert.doesNotMatch(scrub("bad key re_123abc"), /123abc/);
  assert.doesNotMatch(scrub("o'brien@example.com ada.lovelace@ 2a02:8084::1 +2348012345678"), /brien|lovelace|8084|80123/);
  assert.doesNotMatch(scrub(`Unexpected token 'A', "Ada Obi"... is not valid JSON`), /Ada/);
});

test("sentry: the same failure is sent once a minute", async () => {
  await captureError("letters", new Error("down"));
  assert.equal(await captureError("letters", new Error("down")), false);
  assert.equal(calls.length, 1);
});

test("sentry: being down never breaks the caller", async () => {
  globalThis.fetch = async () => { throw new Error("offline"); };
  assert.equal(await captureError("y", new Error("offline case")), false);
});

test("sentry: a crash in a wrapped function is recorded and still thrown", async () => {
  const handler = guard("config", () => { throw new Error("crash"); });
  await assert.rejects(handler(), /crash/);
  assert.equal(event(calls[0]).tags.where, "config");
});

test("sentry: reportError records and emails; a failed email is recorded too", async () => {
  process.env.RESEND_API_KEY = "re_test";
  process.env.EMAIL_FROM = "a@b.co";
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    return new Response("{}", { status: url.includes("resend") ? 500 : 200 });
  };
  assert.equal(await reportError("report-test", new Error("db down")), false);
  const where = calls.filter((c) => c.url.includes("sentry")).map((c) => event(c).tags.where);
  assert.deepEqual(where.sort(), ["notify", "report-test"]);
});

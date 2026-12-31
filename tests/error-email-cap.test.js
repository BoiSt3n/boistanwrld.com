// A long fault must not use up the day's emails with error alerts (audit I-5).
import { test } from "node:test";
import assert from "node:assert/strict";
import { ERRORS_PER_DAY, reportError } from "../api/_lib/notify.js";

test("error emails stop after the daily cap and start again the next day", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2027-01-01T01:00:00Z") });
  t.mock.method(console, "error", () => {});
  let emails = 0;
  t.mock.method(globalThis, "fetch", async () => { emails += 1; return new Response("{}"); });
  process.env.RESEND_API_KEY = "re_test";
  process.env.EMAIL_FROM = "a@b.co";
  delete process.env.SENTRY_DSN;
  for (let i = 0; i < ERRORS_PER_DAY + 3; i++) await reportError(`place-${i}`, new Error("x"));
  assert.equal(emails, ERRORS_PER_DAY);
  t.mock.timers.setTime(Date.parse("2027-01-02T01:00:00Z"));
  await reportError("place-next-day", new Error("x"));
  assert.equal(emails, ERRORS_PER_DAY + 1);
});

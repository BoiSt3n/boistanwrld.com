// Resend's free plan sends 100 emails a day. The daily caps together must stay under it (audit L-4).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ROUTINE_PER_DAY } from "../api/_lib/notify.js";

const cap = (file, key) => Number(readFileSync(file, "utf8").match(new RegExp(`allow\\("${key}", (\\d+), 86400\\)`))[1]);

test("sign-ups, bookings and routine alerts fit inside the daily email quota with room for error alerts", () => {
  const total = cap("api/subscribe.js", "sub:day") + cap("api/book.js", "book:all") + ROUTINE_PER_DAY;
  assert.ok(total <= 95, `daily caps add up to ${total}`);
});

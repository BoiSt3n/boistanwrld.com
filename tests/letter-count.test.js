// The built-in letter counts in index.html show until /api/letters answers (and for crawlers
// with no JS). They must agree with each other: audit 24 Dec N-4 (they said 200, live had 201).
// When letters are added in /admin, bump both numbers here and in index.html.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync("Frontend/index.html", "utf8");

test("built-in letter counts agree with each other", () => {
  const counter = html.match(/id="letter-count">1 of (\d+)</);
  const button = html.match(/id="archive-toggle-label">Read all (\d+) letters</);
  assert.ok(counter && button, "letter count markup not found");
  assert.equal(counter[1], button[1]);
});

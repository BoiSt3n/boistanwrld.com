// Audit of 31 Dec 2026 (night).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (f) => readFileSync(f, "utf8");

const js = read("Frontend/js/worlds.js");

test("the letters list is read inside the time limit", async () => {
  const source = js.match(/async function sendWithin\([\s\S]*?\n}\n/)[0];
  const fetch = async (url, { signal }) => ({ ok: true, json: () => new Promise((_, no) => signal.addEventListener("abort", () => no(new Error("aborted")))) });
  const sendWithin = new Function("fetch", `${source}; return sendWithin;`)(fetch);
  await assert.rejects(sendWithin("x", {}, 20, (res) => res.json()), /aborted/);
});

test("a theme chosen before the letters arrive is honoured", () => {
  assert.match(js, /showLetter\(pool\(\)\[0\] \?\? letters\[0\]/);
});

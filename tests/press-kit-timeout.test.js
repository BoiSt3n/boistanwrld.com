// The press kit download gives up on a stalled connection instead of waiting forever (audit 30 Dec).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("a press photo that never arrives gives up", async (t) => {
  const source = readFileSync("Frontend/js/book.js", "utf8").match(/\nasync function photo\([\s\S]*?\n}\n/)[0];
  const stalled = (url, { signal }) => new Promise((_, no) => signal.addEventListener("abort", () => no(new Error("aborted"))));
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const waiting = new Function("fetch", `${source}; return photo;`)(stalled)("x");
  t.mock.timers.tick(90_000);
  await assert.rejects(waiting, { message: "aborted" });
});

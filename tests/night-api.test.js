// Audit of 31 Dec 2026 (night).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (f) => readFileSync(f, "utf8");
import { clip } from "../api/_lib/core.js";

test("cutting a long city never leaves half an emoji", () => {
  const cut = clip("a".repeat(79) + "\u{1F600}", 80);
  assert.equal(cut, "a".repeat(79));
  assert.ok(cut.isWellFormed());
  assert.equal(clip("Lagos", 80), "Lagos");
});

test("/api/pages with an inherited property name is a plain 404", async () => {
  const { GET } = await import("../api/pages.js");
  for (const name of ["constructor", "__proto__", "toString", "nope"]) {
    assert.equal((await GET(new Request(`https://x/api/pages?page=${name}`))).status, 404, name);
  }
});

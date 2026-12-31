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

test("the recipient count sits inside the send's safety net", () => {
  const send = read("api/admin/mailing.js").match(/async function send\(mailing\)[\s\S]*?\n}\n/)[0];
  assert.ok(send.indexOf("try {\n    // Inside the try") > 0);
  assert.ok(send.indexOf("mailing_recipient_count") > send.indexOf("Inside the try"));
  assert.ok(send.indexOf("mailing_recipient_count") < send.indexOf("catch (err)"));
});

test("plus tags and Gmail dots count as one inbox", async () => {
  const { inbox } = await import("../api/subscribe.js");
  assert.equal(inbox("a.b+news@gmail.com"), "ab@gmail.com");
  assert.equal(inbox("ab@googlemail.com"), "ab@gmail.com");
  assert.equal(inbox("a.b+x@example.com"), "a.b@example.com");
});

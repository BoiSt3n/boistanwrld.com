// One admin sign-in, one email: the database sends the alert (migration 0017), so the page must not too.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("the admin page leaves the sign-in alert to the database", () => {
  const admin = readFileSync("Frontend/admin/admin.js", "utf8");
  assert.doesNotMatch(admin, /signin-alert/, "the browser still sends a second sign-in email");
});

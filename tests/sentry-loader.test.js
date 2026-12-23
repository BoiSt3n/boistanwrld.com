// The Sentry browser loader must never hold up the page: audit M-1 (22 Dec late, carried 23 Dec).
// Without `async` the browser waits for js.sentry-cdn.com before drawing anything.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const pages = readdirSync("Frontend").filter((f) => f.endsWith(".html"));

test("every page that loads the Sentry loader loads it with async", () => {
  let seen = 0;
  for (const page of pages) {
    const html = readFileSync(`Frontend/${page}`, "utf8");
    for (const [tag] of html.matchAll(/<script[^>]*js\.sentry-cdn\.com[^>]*>/g)) {
      seen += 1;
      assert.match(tag, /\sasync[\s>]/, `${page}: Sentry loader blocks rendering`);
    }
  }
  assert.ok(seen >= 1, "no page loads the Sentry loader");
});

test("privacy page tells visitors Sentry receives their IP address and stores it in the US", () => {
  const html = readFileSync("Frontend/privacy.html", "utf8");
  const item = html.match(/<li><strong>Sentry<\/strong>[\s\S]*?<\/li>/);
  assert.ok(item, "privacy page has no Sentry item");
  assert.match(item[0], /IP address/);
  assert.match(item[0], /United States/);
});

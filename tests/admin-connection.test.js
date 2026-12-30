// A weak connection in /admin: every request gives up and says so in plain words (audit 30 Dec).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const admin = readFileSync("Frontend/admin/admin.js", "utf8");
// admin.js needs a page to load, so run just the helper.
const source = admin.match(/const TRY_AGAIN[\s\S]*?\nasync function within[\s\S]*?\n}\n/)[0];
const make = (fetch, onLine = true) => new Function("fetch", "navigator", `${source}; return within;`)(fetch, { onLine });

test("a request that never answers gives up", async () => {
  const stalled = (url, { signal }) => new Promise((_, no) => signal.addEventListener("abort", () => no(new Error("aborted"))));
  await assert.rejects(make(stalled)("x", {}, "slow", 20), { message: "slow" });
});

test("an iPhone's 'Load failed' is never shown as it is", async () => {
  const dropped = async () => { throw new TypeError("Load failed"); };
  await assert.rejects(make(dropped)("x"), { message: /connection dropped/ });
});

test("offline before sending says nothing was changed", async () => {
  await assert.rejects(make(() => assert.fail("sent anyway"), false)("x"), { message: /offline\. Nothing was changed/ });
});

test("no request in /admin skips the time limit", () => {
  const rest = admin.replace(source, "");
  // Left: deleting an unused picture and listing them, both best-effort background tidying.
  assert.equal((rest.match(/await fetch\(/g) ?? []).length, 2, "a new fetch without a time limit");
});

test("a gateway's error page is explained, not shown as a JSON error", async () => {
  const call = admin.match(/\nasync function call\([\s\S]*?\n}\n/)[0];
  const fetch = async () => ({ ok: false, status: 502, text: async () => "<html><body>Bad gateway</body></html>" });
  const run = new Function("fetch", "navigator", "config", `${source}${call}; return call;`)(fetch, { onLine: true }, { url: "", key: "k" });
  await assert.rejects(run("/rest/v1/letters"), { message: /server had a problem.*Try again.*502/, status: 502 });
  await assert.rejects(run("/rest/v1/letters", { method: "POST", body: {} }), { message: /Check whether that saved/ });
});

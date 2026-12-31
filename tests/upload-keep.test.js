// Audit of 31 Dec 2026 (night).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (f) => readFileSync(f, "utf8");

const admin = read("Frontend/admin/admin.js");
const source = admin.match(/const TRY_AGAIN[\s\S]*?\nasync function call\([\s\S]*?\n}\n/)[0];
const call = (fetch) => new Function("fetch", "navigator", "config", `${source}; return call;`)(fetch, { onLine: true }, { url: "", key: "k" });
const save = (fetch) => call(fetch)("/rest/v1/gallery_photos", { method: "POST", body: {} });

test("a save with no clear answer is marked unsure", async () => {
  await assert.rejects(save(async () => { throw new TypeError("Load failed"); }), { unsure: true });
  await assert.rejects(save(async () => ({ ok: false, status: 504, text: async () => "gateway" })), { unsure: true });
});

test("a clear refusal or a failed read is not unsure", async () => {
  const no = async () => ({ ok: false, status: 403, text: async () => '{"message":"no"}' });
  await assert.rejects(save(no), (e) => !e.unsure);
  await assert.rejects(call(async () => { throw new TypeError("x"); })("/rest/v1/letters"), (e) => !e.unsure);
});

test("gallery and press photos are kept when the save may have gone through", () => {
  assert.match(read("Frontend/admin/site-admin.js"), /if \(!err\.unsure\) made\.forEach\(deletePicture\)/);
  assert.match(read("Frontend/admin/book-admin.js"), /if \(!err\.unsure\) \{\s*deletePicture\(full\)/);
});

test("a long send keeps to the mailing it started with", () => {
  const run = admin.match(/async function runSend\(\)[\s\S]*?\n}\n/)[0];
  assert.equal((run.match(/sendCall\("send", id\)/g) ?? []).length, 2);
});

test("a send that fails before starting doesn't say \"0 of null\"", () => {
  assert.match(admin, /out\.total == null \? "Nothing went out/);
});

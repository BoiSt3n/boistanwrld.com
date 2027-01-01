// /admin loses nothing on a slow or dropped connection (audit of 1 Jan 2027).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (f) => readFileSync(`Frontend/admin/${f}`, "utf8");
const admin = read("admin.js");
const fn = (name) => admin.match(new RegExp(`\\n(async )?function ${name}\\([\\s\\S]*?\\n}\\n`))[0];

test("Enter in a one-line box of the letter editor publishes nothing", () => {
  assert.match(admin, /\$\("#editor"\)\.addEventListener\("keydown"[\s\S]{0,120}tagName === "INPUT"\) e\.preventDefault\(\)/);
});

test("a late mailing reply only touches the mailing that is still open", () => {
  assert.match(fn("saveMailing"), /const here = opened === mailingOpens;/);
  assert.match(fn("testMailing"), /sendCall\("test", saved\.id\)/);
  assert.match(fn("sendMailing"), /if \(!here\) throw/);
});

test("letter and song buttons run one at a time", () => {
  assert.match(admin, /oneAtATime\(button, \(\) => saveLetter/);
  assert.match(admin, /oneAtATime\(\$\("\[type=submit\]", form\), \(\) => saveItem/);
});

test("a late delete uses the letter it was asked for", () => {
  assert.doesNotMatch(fn("removeLetter").split("await rest")[1], /editing\.id/);
});

test("a saved song is remembered before the list reloads", () => {
  const save = fn("saveItem");
  assert.ok(save.indexOf("editingItem[kind] = saved") < save.indexOf("await loadItems(kind)"));
});

test("a form that never loaded can't be saved over the real text", () => {
  assert.match(read("book-admin.js"), /if \(kitShown === null\) throw/);
  assert.match(read("site-admin.js"), /if \(aboutShown === null\) throw/);
  assert.match(read("site-admin.js"), /if \(linksShown === null\) throw/);
});

test("saving a song or show leaves its email button as the item says", () => {
  assert.match(admin, /oneAtATime\(\$\("\[type=submit\]", form\), \(\) => saveItem\(kind\)\)\.then\([\s\S]{0,200}releaseMailButton\(\);[\s\S]{0,80}showAlertButton\(\);/);
});

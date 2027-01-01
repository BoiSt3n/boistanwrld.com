// Public site fixes from the audit of 1 Jan 2027.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (f) => readFileSync(`Frontend/js/${f}`, "utf8");
const worlds = read("worlds.js");

test("a linked section is found again once the intro opens", () => {
  assert.match(worlds, /function finishIntro\(\)[\s\S]{0,600}scrollIntoView/);
});

test("curly apostrophes from phone keyboards match straight ones", () => {
  const plainText = new Function(`${worlds.match(/const plainText = .*;/)[0]} return plainText;`)();
  assert.equal(plainText("Don\u2019t"), "don't");
  assert.equal(plainText("Don\u2019t").length, 5); // the <mark> positions rely on this
});

test("a half-typed date is pointed out", () => {
  assert.match(read("book.js"), /validity\.badInput\) return flag/);
});

test("the departures board keeps word gaps, and gaps don't spin", () => {
  assert.match(read("hero.js"), /space\.className='flap-t gap'/);
  assert.match(read("hero.js"), /\.flap-t:not\(\.gap\)/);
});

test("one video plays at a time, and new-tab clicks are left alone", () => {
  assert.match(worlds, /playing\?\.panel\.replaceWith\(playing\.button\)/);
  assert.match(worlds, /\[data-go\]"\);\s*if \(!link \|\| e\.ctrlKey \|\| e\.metaKey/);
});

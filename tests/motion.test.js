// Moving things can be stopped (WCAG 2.2.2) and the rain rests when nobody is there (audit 30 Dec).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (f) => readFileSync(`Frontend/${f}`, "utf8");

test("the pause control is in the menu and the footer", () => {
  assert.equal((read("index.html").match(/class="motion-btn"/g) ?? []).length, 2);
});

test("the page and the character read the same saved choice", () => {
  for (const f of ["js/worlds.js", "js/hero.js"]) assert.match(read(f), /boi-motion-off/, f);
  assert.match(read("css/site.css"), /\.motion-off \*/);
});

test("the rain stops drawing when left alone", () => {
  assert.match(read("js/worlds.js"), /now - lastInput > RAIN_REST_MS\) rain\.running = false/);
});

test("pausing motion also stops smooth scrolling", () => {
  assert.match(read("css/site.css"), /html:has\(body\.motion-off\) \{ scroll-behavior: auto; \}/);
});

test("stopping the rain cancels the queued frame", () => {
  assert.match(read("js/worlds.js"), /function stopRain\(\) \{[^}]*cancelAnimationFrame\(rain\.frame\)/);
});

test("the sound follows the pause button without a reload", () => {
  assert.match(read("js/sound.js"), /setReduceMotion\(value\)/);
  assert.match(read("js/worlds.js"), /sound\.setReduceMotion\(reduceMotion\)/);
});

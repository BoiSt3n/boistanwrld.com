// A returning visitor who left sound on: a phone only allows audio when the finger lifts
// (pointerup), not when it lands (pointerdown), so one try on pointerdown leaves them in silence.
import { test } from "node:test";
import assert from "node:assert/strict";

const listeners = []; // { type, fn, once }
globalThis.localStorage = { getItem: () => "1", setItem() {} };
globalThis.location = { search: "" };
globalThis.document = { addEventListener() {} };
globalThis.addEventListener = (type, fn, opts) => listeners.push({ type, fn, once: Boolean(opts?.once) });
globalThis.removeEventListener = (type, fn) => {
  const i = listeners.findIndex((l) => l.type === type && l.fn === fn);
  if (i >= 0) listeners.splice(i, 1);
};
const fire = (type) => {
  for (const l of listeners.filter((x) => x.type === type)) {
    if (l.once) removeEventListener(type, l.fn);
    l.fn({ type });
  }
};

// Stands in for every audio node and parameter: any property or call answers with another one.
const node = () => new Proxy(function () {}, {
  get: (t, k) => (k === "value" ? 0 : k === Symbol.toPrimitive ? () => 0 : (t[k] ??= node())),
  apply: () => node(),
});
let allowed = false;
let ctx;
globalThis.window = {
  AudioContext: function () {
    ctx = { state: "suspended", currentTime: 0, sampleRate: 100, destination: node() };
    ctx.resume = () => { if (allowed) ctx.state = "running"; };
    ctx.suspend = () => { ctx.state = "suspended"; };
    ctx.createBuffer = () => ({ getChannelData: () => new Float32Array(10) });
    return new Proxy(ctx, { get: (t, k) => (k in t ? t[k] : () => node()) });
  },
};

test("sound that was on comes back on the first tap on a phone", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { createSound } = await import("../Frontend/js/sound.js");
  createSound({});
  fire("pointerdown");            // finger lands: the browser does not allow audio yet
  assert.equal(ctx.state, "suspended");
  allowed = true;
  fire("pointerup");              // finger lifts: now it does
  assert.equal(ctx.state, "running");
  fire("pointerdown");            // once it runs, the page stops listening
  assert.equal(listeners.length, 0);
});

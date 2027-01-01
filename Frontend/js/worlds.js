/**
 * BOI ST#N — The Worlds
 * Intro on every visit, shared rain modulated per world, world navigation, letters, signups and live content from the API.
 * No libraries. Everything degrades: no JS = static page, reduced motion = no glides.
 */
import { trackBoiEvent } from "./analytics.js";
import { detectDeviceCapabilities } from "./ui-utils.js";
import { createSound } from "./sound.js";
import { explainEmail } from "./email-hint.js";

const body = document.body;
const systemCalm = matchMedia("(prefers-reduced-motion: reduce)").matches;
// The visitor's own "Pause motion" choice, remembered on this device. Either one stills the page.
const MOTION_KEY = "boi-motion-off";
let motionOff = false;
try { motionOff = localStorage.getItem(MOTION_KEY) === "1"; } catch { /* storage blocked: motion stays on */ }
let reduceMotion = systemCalm || motionOff;
document.body.classList.toggle("motion-off", motionOff);
const device = detectDeviceCapabilities();
body.classList.add(`device-${device.category}`);

// Sound: off until the visitor turns it on (header button)
const sound = createSound({ button: document.getElementById("sound-btn"), reduceMotion, lite: device.category === "low" });

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/* ==========================================================================
   1. Intro — plays on every visit (brand rule). Tap the character or press Enter.
   ========================================================================== */
function finishIntro() {
  if (body.classList.contains("intro-done")) return;
  body.classList.add("intro-done");
  body.classList.remove("is-intro");
  // Content loads behind the intro and makes the page longer, so a linked section is found again.
  requestAnimationFrame(() => {
    const id = /^#letter-\d+$/.test(location.hash) ? "letters" : location.hash.slice(1);
    if (id) document.getElementById(id)?.scrollIntoView({ behavior: "auto", block: "start" });
  });
}
// The character (hero.js) opens the site when the visitor taps him or presses Enter
if (reduceMotion) finishIntro();
else addEventListener("boi:enter", finishIntro, { once: true });
// Enter opens the site even if the character's script (hero.js) didn't load
$("#intro-skip")?.addEventListener("click", () => setTimeout(finishIntro, 450));

/* ==========================================================================
   3. Shared rain — one canvas, each world modulates it
   ========================================================================== */
const MOODS = {
  //        density speed length slant alpha  r    g    b   pulse
  home:    { d: 1.0, s: 1.0, l: 1.0, a: 0.10, o: 0.32, c: [235, 220, 190], p: 0 },
  music:   { d: 1.0, s: 1.1, l: 1.0, a: 0.12, o: 0.34, c: [230, 205, 150], p: 1 },   // rhythm
  gallery: { d: 0.4, s: 0.25, l: 0.6, a: 0.04, o: 0.18, c: [235, 225, 205], p: 0 },  // slows, stills
  videos:  { d: 0.8, s: 0.9, l: 2.0, a: 0.06, o: 0.22, c: [220, 215, 205], p: 0 },   // motion blur streaks
  shows:   { d: 1.5, s: 1.7, l: 1.2, a: 0.18, o: 0.42, c: [240, 170, 80], p: 0.5 },  // electric
  letters: { d: 0.3, s: 0.12, l: 0.5, a: 0.02, o: 0.16, c: [240, 228, 205], p: 0 }, // nearly still
  about:   { d: 0.6, s: 0.5, l: 0.9, a: 0.08, o: 0.26, c: [245, 195, 120], p: 0 },  // warmest
};
const rain = {
  canvas: $("#rain"),
  ctx: null,
  drops: [],
  cur: { ...MOODS.home, c: [...MOODS.home.c] },
  target: MOODS.home,
  running: false,
  w: 0, h: 0, dpr: 1,
};
function setupRain() {
  const cv = rain.canvas;
  if (!cv || !cv.getContext) return;
  rain.ctx = cv.getContext("2d");
  rain.dpr = Math.min(devicePixelRatio || 1, 1.5);
  rain.w = innerWidth; rain.h = innerHeight;
  cv.width = rain.w * rain.dpr; cv.height = rain.h * rain.dpr;
  rain.ctx.setTransform(rain.dpr, 0, 0, rain.dpr, 0, 0);
  const perf = device.category === "low" ? 0.35 : device.category === "mid" ? 0.6 : 1;
  const count = Math.round(Math.min(220, (rain.w * rain.h) / 7000) * perf);
  rain.drops = Array.from({ length: count }, () => newDrop(true));
}
function newDrop(anywhere) {
  return {
    x: Math.random() * (rain.w + 200) - 100,
    y: anywhere ? Math.random() * rain.h : -20 - Math.random() * 100,
    v: 6 + Math.random() * 7,
    len: 10 + Math.random() * 16,
    z: 0.3 + Math.random() * 0.7, // depth: nearer drops are brighter/faster
    on: Math.random(),            // used for density thinning
  };
}
const lerp = (a, b, t) => a + (b - a) * t;
let t0 = performance.now();
// Low and mid-range phones draw the rain at 30 frames a second: it looks the same and costs half.
const rainSkip = device.category !== "high";
let rainOdd = false;
function drawRain(now) {
  const { ctx, cur, target } = rain;
  if (!ctx) return;
  if (rain.running && rainSkip && (rainOdd = !rainOdd)) { rain.frame = requestAnimationFrame(drawRain); return; }
  const dt = Math.min(50, now - t0) / 16.67;
  t0 = now;
  // Ease towards the active world's mood
  const k = 1 - Math.pow(0.965, dt);
  for (const key of ["d", "s", "l", "a", "o", "p"]) cur[key] = lerp(cur[key], target[key], k);
  for (let i = 0; i < 3; i++) cur.c[i] = lerp(cur.c[i], target.c[i], k);

  // Music: rain carries a beat (~96 bpm). Shows: a faster stage flicker.
  const beat = cur.p > 0.01 ? 1 - cur.p * 0.55 * (1 - Math.abs(Math.sin((now / 625) * Math.PI))) : 1;

  ctx.clearRect(0, 0, rain.w, rain.h);
  ctx.lineCap = "round";
  const [r, g, b] = cur.c.map(Math.round);
  for (const d of rain.drops) {
    if (d.on > cur.d) continue;
    const speed = d.v * cur.s * d.z * dt;
    d.y += speed;
    d.x += speed * cur.a;
    if (d.y > rain.h + 30) Object.assign(d, newDrop(false));
    const len = d.len * cur.l * d.z;
    ctx.strokeStyle = `rgba(${r},${g},${b},${(cur.o * d.z * beat).toFixed(3)})`;
    ctx.lineWidth = d.z * 1.1;
    ctx.beginPath();
    ctx.moveTo(d.x, d.y);
    ctx.lineTo(d.x - len * cur.a, d.y - len);
    ctx.stroke();
  }
  if (now - lastInput > RAIN_REST_MS) rain.running = false; // the last frame stays on screen
  if (rain.running) rain.frame = requestAnimationFrame(drawRain);
}
// Left alone for 20 seconds the rain holds still (as the character falls asleep), to spare the
// phone's battery. Any touch, scroll or key starts it again.
const RAIN_REST_MS = 20_000;
let lastInput = performance.now();
function startRain() {
  lastInput = performance.now();
  if (reduceMotion || rain.running || !rain.ctx) return;
  rain.running = true;
  t0 = performance.now();
  rain.frame = requestAnimationFrame(drawRain);
}
function stopRain() {
  rain.running = false;
  cancelAnimationFrame(rain.frame); // a frame still queued would start a second loop on return
}
setupRain();
if (reduceMotion) drawRain(performance.now()); // one still frame of rain texture, no movement
{
  // The intro covers the whole screen with its own opaque background, so rain drawn under it is never
  // seen: it starts when the site opens (finishIntro), and stops while the tab is hidden.
  // (intro-guard.js can open the site without finishIntro if hero.js fails, so watch the class too.)
  const introOver = () => body.classList.contains("intro-done");
  if (introOver()) startRain();
  else {
    const watch = new MutationObserver(() => {
      if (!introOver()) return;
      watch.disconnect();
      if (!document.hidden) startRain();
    });
    watch.observe(body, { attributes: true, attributeFilter: ["class"] });
  }
  document.addEventListener("visibilitychange", () => (document.hidden ? stopRain() : introOver() && startRain()));
  const stir = () => { if (introOver() && !document.hidden) startRain(); };
  ["pointerdown", "pointermove", "keydown", "scroll"].forEach((ev) => addEventListener(ev, stir, { passive: true, capture: true }));
}
addEventListener("resize", () => {
  clearTimeout(rain.resizeTimer);
  rain.resizeTimer = setTimeout(() => {
    setupRain();
    if (!rain.running) drawRain(performance.now()); // resizing clears the canvas: put one frame back
  }, 200);
});

// "Pause motion" (footer and menu). Hidden when the device already asks for less motion.
function showMotionChoice() {
  $$(".motion-btn").forEach((b) => {
    b.hidden = systemCalm;
    b.textContent = motionOff ? "Play motion" : "Pause motion";
  });
}
$$(".motion-btn").forEach((b) => b.addEventListener("click", () => {
  motionOff = !motionOff;
  reduceMotion = systemCalm || motionOff;
  try { motionOff ? localStorage.setItem(MOTION_KEY, "1") : localStorage.removeItem(MOTION_KEY); } catch { /* not remembered */ }
  body.classList.toggle("motion-off", motionOff);
  showMotionChoice();
  sound.setReduceMotion(reduceMotion);
  if (reduceMotion) stopRain();
  else if (body.classList.contains("intro-done")) startRain();
  if (reduceMotion) $$("#layers [data-speed]").forEach((it) => (it.style.transform = ""));
  dispatchEvent(new CustomEvent("boi:motion", { detail: { off: motionOff } }));
}));
showMotionChoice();

/* ==========================================================================
   4. Active world — modulates mood and nav
   ========================================================================== */
const worlds = $$("main > .world");
let current = "home";

function setWorld(name) {
  if (!name || name === current) return;
  current = name;
  body.dataset.world = name;
  rain.target = MOODS[name] || MOODS.home;
  worlds.forEach((w) => w.classList.toggle("is-active", w.dataset.world === name));
  $$("[data-go]").forEach((a) => {
    const on = a.dataset.go === name;
    a.classList.toggle("is-current", on);
    if (a.closest(".nav, .menu")) on ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current");
  });
  sound.setMood(name);
  if (name !== "videos") sound.duck(false);
  body.classList.toggle("past-hero", name !== "home");
  if (name === "shows" && !flapsHeard && sound.isOn()) {
    flapsHeard = true;
    sound.play("flaps", $$("#shows .flap-t").length);
  }
  if (name === "letters" && !lettersSeen) {
    lettersSeen = true;
    writeLetterText($("#letter-text").textContent);
  }
  if (reduceMotion) {
    rain.cur = { ...rain.target, c: [...rain.target.c] };
    drawRain(performance.now());
  }
}

const io = new IntersectionObserver(
  (entries) => {
    for (const e of entries) if (e.isIntersecting) setWorld(e.target.dataset.world);
  },
  { rootMargin: "-48% 0px -48% 0px" }
);
worlds.forEach((w) => io.observe(w));
$("#home").classList.add("is-active");

/* ==========================================================================
   5. Navigation — moving between sections
   ========================================================================== */
const menu = $("#menu");
const menuBtn = $("#menu-btn");
function toggleMenu(open = menu.hidden) {
  menu.hidden = !open;
  menuBtn.setAttribute("aria-expanded", String(open));
  body.classList.toggle("menu-open", open);
  // Keep keyboard focus inside the open menu
  $("main").inert = open;
  if (open) menu.querySelector("a")?.focus();
}
menuBtn.addEventListener("click", () => toggleMenu());
// Turning a tablet or widening the window hides the menu and its button: close it too,
// or the page behind stays locked.
addEventListener("resize", () => {
  if (!menu.hidden && !menuBtn.getClientRects().length) toggleMenu(false);
});
addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !menu.hidden) { toggleMenu(false); menuBtn.focus(); }
});

/* Keyboard and screen-reader users are taken to what they chose, not left behind on the control. */
function moveFocus(node) {
  node.tabIndex = -1;
  node.focus({ preventScroll: true });
}

function go(name, byKeyboard) {
  const target = name === "home" ? $("#home") : document.getElementById(name);
  if (!target) return;
  if (!menu.hidden) toggleMenu(false);
  if (name !== current && name !== "join") {
    sound.note(name);
    sound.walk(4);
  } else {
    sound.play("tap");
  }
  target.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
  history.replaceState(null, "", name === "home" ? location.pathname : `#${name}`);
  if (byKeyboard) moveFocus(target);
}
document.addEventListener("click", (e) => {
  const el = e.target.closest("a, button");
  if (!el || el.closest("[data-go], #sound-btn, .pet, #letter-next, #letter-share, #letter-prev, #letter-fwd, #archive-toggle, #archive-more, .archive-item, .theme, form, .sl, .pan")) return;
  sound.play("tap");
});
document.addEventListener("click", (e) => {
  const link = e.target.closest("[data-go]");
  if (!link || e.ctrlKey || e.metaKey || e.shiftKey) return; // "open in a new tab" stays the browser's job
  e.preventDefault();
  go(link.dataset.go, e.detail === 0); // detail 0: Enter or a screen reader, not a pointer
});

/* ==========================================================================
   6. Letters & Journal
   One sheet on the desk you can turn through, and the full box of letters
   underneath it: search, filter by theme, open any one. Each letter has its
   own link (#letter-42) so fans can share a specific one.
   ========================================================================== */
const ARCHIVE_PAGE = 24;
let letters = [];
let theme = "all";
let shown = null;
let query = "";
let archiveLimit = ARCHIVE_PAGE;

// Letters this visitor has opened. Lives only in their browser.
const READ_KEY = "boi-letters-read";
const readIds = new Set();
try { JSON.parse(localStorage.getItem(READ_KEY) || "[]").forEach((id) => readIds.add(id)); } catch { /* storage blocked */ }
function markRead(id) {
  if (readIds.has(id)) return;
  readIds.add(id);
  try { localStorage.setItem(READ_KEY, JSON.stringify([...readIds])); } catch { /* storage blocked */ }
}

const pool = () => (theme === "all" ? letters : letters.filter((l) => l.theme === theme));

function updateCount() {
  const list = pool();
  const i = list.indexOf(shown);
  const label = theme === "all" ? "" : ` ${theme}`;
  $("#letter-count").textContent = i < 0 ? `${list.length}${label}` : `${i + 1} of ${list.length}${label}`;
}

// The words surface one at a time (Afro Unsaid: nothing is said all at once)
let lettersSeen = false;
let flapsHeard = false;
function writeLetterText(text) {
  const q = $("#letter-text");
  if (reduceMotion || !lettersSeen) { q.textContent = text; return; }
  sound.play("breath");
  const parts = text.split(/(\s+)/);
  let i = 0;
  q.replaceChildren(...parts.map((part) => {
    if (/^\s+$/.test(part) || !part) return document.createTextNode(part);
    const w = document.createElement("span");
    w.className = "w";
    w.style.setProperty("--i", String(Math.min(i++, 40)));
    w.textContent = part;
    return w;
  }));
}

function showLetter(next, { animate = true, dir = 1 } = {}) {
  if (!next) return;
  shown = next;
  markRead(next.id);
  // On a #letter-5 link, turning the page moves the address with it, so a reload or copy stays right.
  if (location.hash.startsWith("#letter-")) history.replaceState(null, "", `#letter-${next.id}`);
  const card = $("#letter");
  const swap = () => {
    // A letter given a title in /admin shows it, as its own /letters/N page does.
    const title = next.title?.trim();
    $("#letter-no").textContent = title ? `Letter No. ${next.id} · ${title}` : `Letter No. ${next.id}`;
    $("#letter-theme").textContent = next.themeName || next.theme;
    writeLetterText(next.letter);
    updateCount();
    renderArchive();
  };
  if (!animate || reduceMotion) { swap(); return; }
  card.dataset.dir = dir < 0 ? "back" : "fwd";
  card.classList.remove("is-arriving");
  card.classList.add("is-turning");
  setTimeout(() => {
    swap();
    card.classList.remove("is-turning");
    card.classList.add("is-arriving");
    setTimeout(() => card.classList.remove("is-arriving"), 420);
  }, 260);
}

function step(dir) {
  if (noLetters()) return;
  const list = pool();
  if (!list.length) return;
  const i = list.indexOf(shown);
  const next = i < 0 ? list[0] : list[(i + dir + list.length) % list.length];
  sound.play("paper");
  showLetter(next, { dir });
}

function pickRandom() {
  if (noLetters()) return;
  const list = pool();
  if (!list.length) return;
  let next = list[Math.floor(Math.random() * list.length)];
  if (list.length > 1 && next === shown) next = list[(list.indexOf(next) + 1) % list.length];
  showLetter(next);
}

/* ---------- The full box of letters ---------- */
const archive = $("#archive");
const archiveList = $("#archive-list");

// Phones type curly apostrophes; most letters have straight ones. Same length, so marks still line up.
const plainText = (s) => s.toLowerCase().replace(/[\u2018\u2019]/g, "'");

function matches(l) {
  if (!query) return true;
  if (/^\d+$/.test(query)) return String(l.id) === query;
  return [l.letter, l.title, l.theme, l.themeName].some((v) => v && plainText(v).includes(query));
}

// Wraps the searched words in <mark> without ever writing letter text as HTML
function textWithMark(text) {
  const frag = document.createDocumentFragment();
  if (!query || /^\d+$/.test(query)) { frag.append(text); return frag; }
  const lower = plainText(text);
  let at = 0;
  for (let i = lower.indexOf(query); i !== -1; i = lower.indexOf(query, at)) {
    frag.append(text.slice(at, i));
    const m = document.createElement("mark");
    m.textContent = text.slice(i, i + query.length);
    frag.append(m);
    at = i + query.length;
  }
  frag.append(text.slice(at));
  return frag;
}

function renderArchive() {
  if (archive.hidden || !letters.length) return;
  const found = pool().filter(matches);
  const visible = found.slice(0, archiveLimit);
  const items = visible.map((l) => {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "archive-item";
    btn.dataset.id = l.id;
    if (readIds.has(l.id)) btn.classList.add("is-read");
    if (l === shown) btn.setAttribute("aria-current", "true");
    const no = document.createElement("span");
    no.className = "archive-no";
    no.textContent = String(l.id).padStart(3, "0");
    const text = document.createElement("span");
    text.className = "archive-text";
    if (l.title?.trim()) {
      const name = document.createElement("strong");
      name.append(textWithMark(l.title.trim()));
      text.append(name, document.createElement("br"));
    }
    text.append(textWithMark(l.letter));
    const tag = document.createElement("span");
    tag.className = "archive-theme";
    tag.textContent = l.themeName || l.theme;
    btn.append(no, text, tag);
    li.append(btn);
    return li;
  });
  const held = archiveList.contains(document.activeElement) ? document.activeElement.dataset.id : null;
  archiveList.replaceChildren(...items);
  if (held) archiveList.querySelector(`[data-id="${held}"]`)?.focus({ preventScroll: true });

  const readHere = pool().filter((l) => readIds.has(l.id)).length;
  const scope = theme === "all" ? "letters" : `${theme} letters`;
  $("#archive-status").textContent = !found.length
    ? "No letter says that yet. Try another word."
    : `${query ? `${found.length} of ${pool().length}` : found.length} ${scope} · you've opened ${readHere}`;
  $("#archive-more").hidden = found.length <= archiveLimit;
}

const builtInArchiveLabel = $("#archive-toggle-label").textContent;

/* The letters didn't arrive (weak connection, server trouble): say so and try again,
   rather than opening an empty box with buttons that do nothing. */
async function retryLetters() {
  const status = $("#archive-status");
  status.textContent = "Loading the letters…";
  await loadLetters();
  if (letters.length) return renderArchive();
  const link = el("a", null, "open the letters page");
  link.href = "/letters";
  status.replaceChildren("The letters couldn't load. Check your connection and try again, or ", link, ".");
}
/** True while there are no letters to turn: opens the box, which says why and tries again. */
function noLetters() {
  if (letters.length) return false;
  if (archive.hidden) setArchive(true);
  else retryLetters();
  return true;
}

function setArchive(open) {
  archive.hidden = !open;
  $("#archive-toggle").setAttribute("aria-expanded", String(open));
  $("#archive-toggle-label").textContent = open ? "Close the letters" : letters.length ? `Read all ${letters.length} letters` : builtInArchiveLabel;
  if (open) {
    archiveLimit = ARCHIVE_PAGE;
    if (letters.length) renderArchive();
    else retryLetters();
    sound.play("paper");
  } else {
    sound.play("tap");
  }
}

$("#archive-toggle").addEventListener("click", () => setArchive(archive.hidden));
$("#archive-more").addEventListener("click", () => {
  const before = archiveList.children.length;
  archiveList.children[before - 1]?.querySelector("button")?.blur();
  archiveLimit += ARCHIVE_PAGE;
  renderArchive();
  archiveList.children[before]?.querySelector("button")?.focus({ preventScroll: true });
  sound.play("tap");
});
let searchTimer;
$("#archive-search").addEventListener("input", (e) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    query = plainText(e.target.value.trim()).replace(/^(no\.?|#)\s*/, "");
    archiveLimit = ARCHIVE_PAGE;
    renderArchive();
  }, 120);
});
archiveList.addEventListener("click", (e) => {
  const btn = e.target.closest(".archive-item");
  if (!btn) return;
  const l = letters.find((x) => x.id === Number(btn.dataset.id));
  if (!l) return;
  sound.play("paper");
  showLetter(l);
  history.replaceState(null, "", `#letter-${l.id}`);
  $("#letter").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
  if (e.detail === 0) moveFocus($("#letter")); // the list is rebuilt, which would drop keyboard focus
});

/* ---------- Controls ---------- */
$("#letter-prev").addEventListener("click", () => step(-1));
$("#letter-fwd").addEventListener("click", () => step(1));
$("#letter-next").addEventListener("click", () => { sound.play("paper"); pickRandom(); });
$("#themes").addEventListener("click", (e) => {
  const btn = e.target.closest(".theme");
  if (!btn) return;
  theme = btn.dataset.theme;
  $$(".theme").forEach((b) => {
    b.classList.toggle("is-on", b === btn);
    b.setAttribute("aria-pressed", String(b === btn));
  });
  archiveLimit = ARCHIVE_PAGE;
  sound.play("paper");
  // A theme with nothing published yet still has to show that: an empty list and "0 hope".
  if (!pool().length) { renderArchive(); updateCount(); }
  pickRandom();
});
// Arrow keys turn the letters while you're in this section (not while typing)
$("#letters").addEventListener("keydown", (e) => {
  if (e.target.closest("input, textarea") || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === "ArrowRight") { e.preventDefault(); step(1); }
  if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); }
});
$("#letter-share").addEventListener("click", async () => {
  const text = `"${$("#letter-text").textContent}" — BOI ST#N @letterfroboistn`;
  // Each letter has its own page, so a shared link shows that letter in previews and search.
  const url = `https://boistanwrld.com/letters/${shown?.id ?? 1}`;
  try {
    if (navigator.share) await navigator.share({ text, url });
    else {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      $("#letter-share").textContent = "Copied";
      setTimeout(() => ($("#letter-share").textContent = "Share"), 1600);
    }
    sound.play("share");
    trackBoiEvent({ type: "SHARE", entity: "Letter", entityId: String(shown?.id ?? 1) });
  } catch { /* share sheet dismissed */ }
});

// A shared link (#letter-42) opens straight onto that letter
function openFromHash() {
  const m = location.hash.match(/^#letter-(\d+)$/);
  if (!m) return false;
  const l = letters.find((x) => x.id === Number(m[1]));
  if (!l) return false;
  showLetter(l, { animate: false });
  requestAnimationFrame(() => $("#letters").scrollIntoView({ behavior: "auto", block: "start" }));
  return true;
}
addEventListener("hashchange", openFromHash);

// Categories added in the admin get their own theme button
function addNewThemes() {
  const known = new Set($$(".theme").map((b) => b.dataset.theme));
  letters.forEach((l) => {
    if (known.has(l.theme)) return;
    known.add(l.theme);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "theme";
    btn.dataset.theme = l.theme;
    btn.textContent = l.themeName || l.theme;
    $("#themes").append(btn);
  });
}

let lettersRequest = null; // one request at a time, however many taps
function loadLetters() {
  return (lettersRequest ??= fetchLetters().finally(() => { lettersRequest = null; }));
}
async function fetchLetters() {
  try {
    // Only published letters, managed from /admin
    // The list is read inside the time limit too, so a reply that stalls halfway gives up.
    const list = await sendWithin("/api/letters", {}, 15000, (res) => (res.ok ? res.json() : null));
    if (!list) return;
    letters = list.sort((a, b) => a.id - b.id);
  } catch { return; /* keep the letter already in the HTML */ }
  if (!letters.length) return;
  addNewThemes();
  if (archive.hidden) $("#archive-toggle-label").textContent = `Read all ${letters.length} letters`;
  $$(".theme").forEach((b) => b.setAttribute("aria-pressed", String(b.classList.contains("is-on"))));
  if (!openFromHash()) showLetter(pool()[0] ?? letters[0], { animate: false });
}
loadLetters();

/* ==========================================================================
   7. Signups (newsletter)
   ========================================================================== */
/** fetch that gives up after `ms`, so a weak connection never leaves the form waiting forever. */
async function sendWithin(url, init, ms = 15000, read = (res) => res) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), ms);
  try { return await read(await fetch(url, { ...init, signal: stop.signal })); }
  finally { clearTimeout(timer); }
}

$$("form.signup").forEach((form) => {
  form.email.addEventListener("input", () => form.email.removeAttribute("aria-invalid"));
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const status = $(".signup-status", form);
    const email = form.email.value.trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      status.textContent = "Please enter a valid email address.";
      sound.play("decline");
      form.email.focus();
      return;
    }
    if (form.city && !form.city.value.trim()) {
      status.textContent = "Add your city too.";
      sound.play("decline");
      form.city.focus();
      return;
    }
    if (navigator.onLine === false) {
      status.textContent = "You're offline. Try again when you're back online.";
      sound.play("decline");
      return;
    }
    const btn = $("[type=submit]", form); // not the "Did you mean" button in the status line
    btn.disabled = true;
    status.textContent = "Sealing your letter…";
    try {
      const res = await sendWithin("/api/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, honeypot: form.honeypot.value, ...(form.city ? { city: form.city.value.trim() } : {}) }),
      });
      if (res.status === 400) {
        // A typo'd, throwaway or mail-less address: say which, and offer the fix for a typo.
        explainEmail(status, await res.json().catch(() => ({})), form.email);
        sound.play("decline");
        return;
      }
      if (!res.ok) throw new Error(String(res.status));
      status.textContent = "Check your inbox to confirm. Already on the list? You're set.";
      dispatchEvent(new CustomEvent('boi:signup',{detail:{form,city:form.city?form.city.value.trim():''}}));
      form.reset();
      sound.play("seal");
      trackBoiEvent({ type: "FAN_SIGNUP", meta: { list: form.dataset.tag } });
    } catch (err) {
      status.textContent =
        err.name === "AbortError" ? "The connection is slow. If no email comes in a few minutes, try again; you won't be signed up twice."
        : err.message === "429" ? "Too many tries just now. Please try again later."
        : "That didn't go through. Please try again in a moment.";
      sound.play("decline");
    } finally {
      btn.disabled = false;
    }
  });
});

/* ==========================================================================
   8. Songs, videos and shows from /admin (via /api/content)
   The page ships with today's content in the HTML; if the request fails, that stays.
   ========================================================================== */
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};
const safeUrl = (u) => {
  // An empty field from /admin is no link at all (new URL(null) would make it "/null")
  if (typeof u !== "string" || !u.trim()) return null;
  try { const p = new URL(u, location.href); return p.protocol === "https:" ? p.href : null; }
  catch { return null; }
};
const ARTIST = {
  spotify: "https://open.spotify.com/artist/65RvO7oWFGwEVzHTJmcHeg",
  apple: "https://music.apple.com/ng/artist/boi-st-n/1854379719",
  youtube: "https://www.youtube.com/@lettersfromboistn",
};
/** A song's own links; a song with none yet falls back to the artist pages, as before. */
function songLinks(r) {
  const own = [
    ["spotify", "Spotify", safeUrl(r.spotify_url)],
    ["apple-music", "Apple Music", safeUrl(r.apple_url)],
    ["youtube-music", "YouTube Music", safeUrl(r.ytmusic_url)],
  ].filter(([, , url]) => url);
  return own.length ? own : [["spotify", "Spotify", ARTIST.spotify], ["apple-music", "Apple Music", ARTIST.apple], ["youtube", "YouTube", ARTIST.youtube]];
}
function outLink(cls, text, url, platform, title) {
  const a = el("a", cls, text);
  a.href = url; a.target = "_blank"; a.rel = "noopener";
  a.dataset.track = "STREAM_CLICK"; a.dataset.platform = platform;
  a.dataset.song = title; // the page-wide data-track listener records the click
  return a;
}
function coverImg(url, alt) {
  const img = el("img");
  img.src = url; img.alt = alt; img.loading = "lazy"; img.decoding = "async";
  return img;
}

function renderReleases(releases) {
  if (!Array.isArray(releases) || !releases.length) return;
  const [f, ...rest] = releases; // newest released song leads
  $("#feature-title").textContent = f.title;
  $("#now-title").textContent = f.title;
  $("#feature-sub").textContent = f.line || "";
  $("#feature-sub").hidden = !f.line;
  $("#feature-desc").textContent = f.description || "";
  $("#feature-desc").hidden = !f.description;
  const sleeve = $(".feature-sleeve");
  const cover = safeUrl(f.cover);
  if (cover) sleeve.replaceChildren(coverImg(cover, `${f.title} cover art`));
  else sleeve.replaceChildren(el("span", null, f.title.slice(0, 2).toUpperCase()));
  const links = songLinks(f);
  $("#feature-platforms").replaceChildren(...links.map(([platform, name, url], i) => {
    if (i) return outLink("ghost plat-btn", name, url, platform, f.title);
    const a = outLink("btn mag plat-main", null, url, platform, f.title);
    a.innerHTML = '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14"><path d="M2 1l11 6-11 6z"/></svg>';
    a.append(el("span", null, `Listen on ${name}`));
    return a;
  }));

  const wall = $("#release-grid");
  $(".wall-head").hidden = !rest.length;
  wall.hidden = !rest.length;
  wall.replaceChildren(...rest.slice(0, 12).map((r, i) => {
    const rec = el("div", "record");
    const links = songLinks(r);
    const sl = outLink("sl", null, links[0][2], links[0][0], r.title);
    sl.setAttribute("aria-label", `Listen to ${r.title} on ${links[0][1]}`);
    const c = el("span", `cover ${i % 2 ? "art-gold" : "art-night"}`);
    const art = safeUrl(r.cover);
    c.append(art ? coverImg(art, `${r.title} cover art`) : el("span", "cover-mark", r.title.slice(0, 2).toUpperCase()));
    sl.append(el("span", "disc"), c);
    rec.append(sl, el("p", "rec-title", r.title));
    if (r.line) rec.append(el("p", "rec-meta", r.line));
    const more = el("p", "rec-links");
    more.append(...links.map(([platform, name, url]) => {
      const a = outLink(null, name, url, platform, r.title);
      a.setAttribute("aria-label", `${r.title} on ${name}`);
      return a;
    }));
    rec.append(more);
    return rec;
  }));
  watchRecords();
}

const longDate = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
const flapDate = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "2-digit", month: "short" }).toUpperCase();

function renderShows(upcoming, past) {
  const board = $("#show-board");
  if (Array.isArray(upcoming) && upcoming.length) {
    $("#show-alerts").hidden = false;
    const table = el("div");
    table.setAttribute("role", "table");
    table.setAttribute("aria-label", "Upcoming shows");
    const body = el("div");
    body.setAttribute("role", "rowgroup");
    body.append(...upcoming.map((sh) => {
      const row = el("div", "board-row");
      row.setAttribute("role", "row");
      const date = el("span");
      date.setAttribute("role", "cell");
      date.setAttribute("aria-label", longDate(sh.show_date));
      flapify(date, flapDate(sh.show_date));
      const where = el("span");
      where.setAttribute("role", "cell");
      where.append(el("span", "board-kind", sh.kind || "Show"), el("span", "board-city", [sh.city, sh.country].filter(Boolean).join(", ")));
      if (sh.venue) where.append(el("span", "board-venue", sh.venue));
      const tix = el("span");
      tix.setAttribute("role", "cell");
      const url = safeUrl(sh.ticket_url);
      if (url) {
        const a = el("a", "board-tix", "Get tickets");
        a.href = url; a.target = "_blank"; a.rel = "noopener";
        a.setAttribute("aria-label", `Get tickets for ${sh.city}, ${longDate(sh.show_date)}`);
        a.addEventListener("click", () => trackBoiEvent({ type: "EVENT_INTEREST", entity: "Show", entityId: sh.id }));
        tix.append(a);
      } else if (sh.details) {
        tix.append(el("span", "board-details", sh.details));
      }
      row.append(date, where, tix);
      return row;
    }));
    table.append(body);
    board.replaceChildren(table);
  }

  if (Array.isArray(past) && past.length) {
    $("#log-list").replaceChildren(...past.map((sh) => {
      const li = el("li", "log-item");
      const photo = safeUrl(sh.photo);
      if (photo) li.append(coverImg(photo, `${sh.kind || "Show"} in ${sh.city}`));
      li.append(el("p", "log-when", `${longDate(sh.show_date)} · ${sh.city}`));
      if (sh.venue) li.append(el("p", "log-venue", sh.venue));
      const clip = safeUrl(sh.clip_url);
      if (clip) {
        const a = el("a", "ghost");
        a.href = clip; a.target = "_blank"; a.rel = "noopener";
        a.innerHTML = '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 14 14"><path d="M2 1l11 6-11 6z"/></svg>';
        a.append(el("span", null, "Watch the clip"));
        li.append(a);
      }
      return li;
    }));
    $("#logbook").hidden = false;
  }
}

function renderVideos(videos) {
  if (!Array.isArray(videos) || !videos.length) return;
  const list = $("#video-list");
  const playIcon = () => {
    const span = el("span", "pan-play");
    span.innerHTML = '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14"><path d="M3 1l10 6-10 6z"/></svg>';
    return span;
  };
  let playing = null;
  list.replaceChildren(
    ...videos.slice(0, 6).map((v, i) => {
      const id = /^[\w-]{11}$/.test(v.youtube_id || "") ? v.youtube_id : null;
      if (!id) return el("span");
      const pan = el("button", "pan");
      pan.type = "button";
      pan.setAttribute("aria-label", `Play ${v.title}`);
      // Stanley's own thumbnail when he uploads one, YouTube's otherwise
      pan.append(coverImg(safeUrl(v.thumbnail) || `https://img.youtube.com/vi/${id}/hqdefault.jpg`, ""));
      const copy = el("span", "pan-copy");
      if (!i) copy.append(el("span", "label", "Newest"));
      copy.append(el("span", "pan-title", v.title));
      pan.append(el("span", "pan-shade"), playIcon(), copy);
      // Load the heavy player only when asked
      pan.addEventListener("click", (e) => {
        sound.play("whoosh");
        const iframe = el("iframe");
        iframe.src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&playsinline=1`;
        iframe.title = v.title;
        iframe.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
        iframe.allowFullscreen = true;
        // One player at a time: put the last one's picture back.
        playing?.panel.replaceWith(playing.button);
        // A player can't live inside a <button>: swap the button for a plain panel
        const live = el("div", "pan is-playing");
        live.append(iframe);
        pan.replaceWith(live);
        playing = { panel: live, button: pan };
        if (e.detail === 0) iframe.focus({ preventScroll: true }); // the button that had focus is gone
        sound.duck(true);
        trackBoiEvent({ type: "VIDEO_PLAY", entity: "Video", entityId: v.id });
      });
      return pan;
    })
  );
}

/* About, gallery and footer links from /admin. Each one keeps the built-in HTML when it's empty. */
function renderAbout(about) {
  if (!about || typeof about.lede !== "string" || !about.lede.trim()) return;
  // A blank line in /admin starts a new paragraph
  $(".about-lede").replaceChildren(...about.lede.trim().split(/\n\s*\n/).map((para) => el("p", null, para.trim())));
  const lines = (Array.isArray(about.pillars) ? about.pillars : []).filter((p) => p && typeof p.title === "string" && typeof p.line === "string");
  const dl = $(".pillars");
  if (!lines.length) { dl.hidden = true; return; }
  dl.hidden = false;
  dl.replaceChildren(...lines.map((p) => { const d = el("div"); d.append(el("dt", null, p.title), el("dd", null, p.line)); return d; }));
}

const sitePath = (u) => (typeof u === "string" && /^\/Images\/gallery\/[a-z0-9-]+\.webp$/.test(u) ? u : null);

/* A photo that fails to load (weak connection, a cancelled request) gets one fresh try, then goes quietly
   instead of showing the browser's broken-image icon. */
function guardImg(img) {
  let retrying = false;
  const failed = () => {
    if (retrying) return; // ignore a queued duplicate error while the retry is pending
    if (!img.dataset.retried) {
      img.dataset.retried = "1";
      retrying = true;
      const src = img.currentSrc || img.src;
      setTimeout(() => {
        retrying = false;
        img.removeAttribute("srcset");
        img.src = src.replace(/([?&])retry=1(&|$)/, "$1").replace(/[?&]$/, "") + (src.includes("?") ? "&" : "?") + "retry=1";
      }, 900);
      return;
    }
    if (img.classList.contains("shot-c")) img.remove();
    else (img.closest("figure") || img).hidden = true;
  };
  img.addEventListener("error", failed);
  if (img.complete && img.currentSrc && !img.naturalWidth) failed(); // it failed before this ran
}
function galleryImg(src, alt, g) {
  const img = el("img");
  img.src = src; img.alt = alt; img.loading = "lazy"; img.decoding = "async";
  if (g.width && g.height) { img.width = g.width; img.height = g.height; }
  // The site's own images come in two sizes.
  if (sitePath(src) && src.endsWith("-960.webp")) {
    img.srcset = `${src.replace("-960.webp", "-480.webp")} 480w, ${src} 960w`;
    img.sizes = "(min-width: 960px) 30vw, 46vw";
  }
  guardImg(img);
  return img;
}
/** "dsc1978-bw" from ".../dsc1978-bw-480.webp" or "/Images/gallery/dsc1978-bw-960.webp" */
const photoName = (u) => (u || "").split("/").pop().replace(/-(480|960)\.webp.*$/, "");
function renderGallery(gallery) {
  if (!Array.isArray(gallery)) return;
  const shots = gallery.map((g) => {
    const bw = sitePath(g.bw) || safeUrl(g.bw), colour = sitePath(g.colour) || safeUrl(g.colour);
    const alt = typeof g.alt === "string" ? g.alt : "";
    if (!bw && !colour) return null;
    const fig = el("figure", bw && colour ? "shot" : bw ? "shot shot-solo" : "shot shot-filter");
    fig.append(galleryImg(bw || colour, alt, g));
    if (bw && colour) { const c = galleryImg(colour, "", g); c.className = "shot-c"; fig.append(c); }
    return fig;
  }).filter(Boolean);
  if (!shots.length) return;
  // Same photos and captions as the page already shows? Leave them, so nothing in flight gets cancelled.
  const sig = (figs) => figs.map((f) => [...$$("img", f)].map((i) => photoName(i.getAttribute("src")) + "|" + i.alt).join(",")).join(";");
  const grid = $("#gallery-grid");
  if (sig([...grid.children]) === sig(shots)) return;
  grid.replaceChildren(...shots);
  watchColour($("#gallery-grid"));
}

function renderLinks(links) {
  if (!Array.isArray(links)) return;
  const items = links.map((l) => {
    const url = safeUrl(l?.url);
    if (!url || typeof l.label !== "string" || !l.label.trim()) return null;
    const a = el("a", null, l.label.trim());
    a.href = url; a.target = "_blank"; a.rel = "noopener";
    a.dataset.track = "SOCIAL_CLICK";
    a.dataset.platform = l.label.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40);
    return a;
  }).filter(Boolean);
  if (items.length) $('.footer nav[aria-label="Social"]').replaceChildren(...items);
}

async function loadContent() {
  try {
    const res = await fetch("/api/content", { credentials: "omit" });
    if (!res.ok) return;
    const data = await res.json();
    renderReleases(data.releases);
    renderVideos(data.videos);
    renderShows(data.upcoming, data.past);
    renderAbout(data.about);
    renderGallery(data.gallery);
    renderLinks(data.links);
    describeForSearch(data.releases, data.upcoming);
  } catch { /* keep what the page already shows */ }
}

/* Songs and upcoming shows as structured data, so search engines can list them as BOI ST#N's
   songs and events. Joins the artist block in the page head through its @id. */
function describeForSearch(releases, upcoming) {
  const site = "https://boistanwrld.com";
  const artist = { "@id": `${site}/#artist` };
  const songs = (Array.isArray(releases) ? releases : []).filter((r) => r?.slug).map((r) => ({
    "@type": "MusicRecording", "@id": `${site}/music/${r.slug}`, name: r.title, url: `${site}/music/${r.slug}`,
    ...(r.release_date && { datePublished: r.release_date }),
  }));
  const events = (Array.isArray(upcoming) ? upcoming : []).map((sh) => ({
    "@type": "MusicEvent",
    name: `BOI ST#N ${sh.kind && sh.kind !== "Show" ? sh.kind.toLowerCase() : "live"} in ${sh.city}`,
    startDate: sh.show_date,
    eventStatus: "https://schema.org/EventScheduled",
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    location: {
      "@type": "Place", name: sh.venue || sh.city,
      address: { "@type": "PostalAddress", addressLocality: sh.city, ...(sh.country && { addressCountry: sh.country }) },
    },
    performer: artist, organizer: artist,
    ...(sh.details && { description: sh.details }),
    ...(safeUrl(sh.ticket_url) && { offers: { "@type": "Offer", url: safeUrl(sh.ticket_url), availability: "https://schema.org/InStock" } }),
  }));
  if (!songs.length && !events.length) return;
  const tag = document.createElement("script");
  tag.type = "application/ld+json";
  // textContent and JSON.stringify: nothing from the database can become markup here.
  tag.textContent = JSON.stringify({
    "@context": "https://schema.org", "@type": "MusicGroup", ...artist,
    ...(songs.length && { track: songs }), ...(events.length && { event: events }),
  });
  document.head.append(tag);
}
// Don't compete with the hero for bandwidth
("requestIdleCallback" in window ? requestIdleCallback : setTimeout)(loadContent, { timeout: 2500 });

/* ==========================================================================
   9. Afro Unsaid effects (approved mockups, Dec 2026)
   ========================================================================== */
const finePointer = matchMedia("(hover: hover) and (pointer: fine)").matches;

/* Record wall: on phones the vinyl eases out of its sleeve once it's on screen */
const recordIO = "IntersectionObserver" in window
  ? new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.add("is-out"); sound.play("sleeve"); recordIO.unobserve(e.target); }
    }, { threshold: 0.6 })
  : null;
// Records: the sleeve slide on hover, a needle drop when you pick one
document.addEventListener("pointerover", (e) => {
  const sl = e.target.closest(".sl");
  if (sl && finePointer && !sl.contains(e.relatedTarget)) sound.play("sleeve");
});
document.addEventListener("click", (e) => { if (e.target.closest(".sl")) sound.play("needle"); });
function watchRecords() {
  $$(".record").forEach((r) => (recordIO ? recordIO.observe(r) : r.classList.add("is-out")));
}
watchRecords();

/* Gallery: black and white first. On touch screens the colour comes through
   as a photo reaches the middle of the screen; with a mouse, on hover (CSS). */
if (finePointer) {
  document.addEventListener("pointerover", (e) => {
    const ph = e.target.closest(".shot:not(.shot-solo), .pair");
    if (ph && !ph.contains(e.relatedTarget)) sound.play("colour");
  });
}
const colourIO = !finePointer && "IntersectionObserver" in window
  ? new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting && !e.target.classList.contains("is-colour")) sound.play("colour");
        e.target.classList.toggle("is-colour", e.isIntersecting);
      }
    }, { rootMargin: "-38% 0px -38% 0px" })
  : null;
/** Also called when /admin's gallery replaces the built-in photos. */
function watchColour(root = document) {
  if (colourIO) $$(".shot:not(.shot-solo), .pair", root).forEach((s) => colourIO.observe(s));
}
watchColour();
$$("#gallery-grid img").forEach(guardImg);

/* Shows: departures-board letters */
function flapify(node, text) {
  node.classList.add("flap");
  // Screen readers get the words once; the tiles are decoration. Tiles are grouped by word
  // so a narrow phone breaks the board between words, never inside one.
  let i = 0;
  const words = text.split(" ").map((word, w) => {
    const group = el("span", "flap-word");
    group.setAttribute("aria-hidden", "true");
    if (w) group.append(el("span", "flap-t gap"));
    group.append(...[...word].map((ch) => {
      const t = el("span", "flap-t", ch);
      t.style.setProperty("--i", String(i++));
      return t;
    }));
    return group;
  });
  node.replaceChildren(el("span", "sr-only", node.getAttribute("aria-label") || text), ...words);
  node.removeAttribute("aria-label");
  return node;
}
$$("[data-flap]").forEach((n) => flapify(n, n.dataset.flap));

/* About: the dot portrait gathers itself when you arrive */
const dotsFig = $("#about-dots");
function drawDots(data) {
  const cv = $(".dots-canvas", dotsFig);
  const ctx = cv.getContext && cv.getContext("2d");
  if (!ctx) return;
  const box = dotsFig.getBoundingClientRect();
  const dpr = Math.min(devicePixelRatio || 1, 2);
  cv.width = Math.round(box.width * dpr);
  cv.height = Math.round(box.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const cell = box.width / data.w;
  const dots = [];
  for (let i = 0; i < data.p.length; i += 3) {
    const t = data.p[i + 2] / 9;
    dots.push({
      x: (data.p[i] + 0.5) * cell, y: (data.p[i + 1] + 0.5) * (box.height / data.h),
      r: cell * (0.12 + 0.34 * t),
      c: t > 0.55 ? `rgba(245,236,214,${0.35 + 0.65 * t})` : `rgba(212,175,55,${0.35 + 0.65 * t})`,
      sx: Math.random() * box.width, sy: box.height + Math.random() * box.height * 0.6,
      delay: Math.random() * 700,
    });
  }
  const DUR = 1400;
  const ease = (k) => 1 - Math.pow(1 - k, 3);
  const start = performance.now();
  dotsFig.classList.add("is-live");
  sound.play("gather", (DUR + 700) / 1000);
  function frame(now) {
    const el2 = now - start;
    ctx.clearRect(0, 0, box.width, box.height);
    let moving = false;
    for (const d of dots) {
      let k = reduceMotion || device.category === "low" ? 1 : Math.min(1, Math.max(0, (el2 - d.delay) / DUR));
      if (k < 1) moving = true;
      k = ease(k);
      ctx.fillStyle = d.c;
      ctx.beginPath();
      ctx.arc(d.sx + (d.x - d.sx) * k, d.sy + (d.y - d.sy) * k, d.r, 0, Math.PI * 2);
      ctx.fill();
    }
    if (moving) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
if (dotsFig && "IntersectionObserver" in window) {
  const dotsIO = new IntersectionObserver(async (entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    dotsIO.disconnect();
    try {
      const res = await fetch("Images/about-dots.json");
      if (res.ok) drawDots(await res.json());
    } catch { /* the still dot portrait stays */ }
  }, { threshold: 0.25 });
  dotsIO.observe(dotsFig);
}

/* Magnetic Listen buttons (mouse only): they lean towards the cursor */
if (finePointer && !systemCalm) {
  $$(".mag").forEach((b) => {
    b.addEventListener("pointermove", (e) => {
      if (reduceMotion) return;
      const r = b.getBoundingClientRect();
      const x = (e.clientX - r.left - r.width / 2) * 0.25;
      const y = (e.clientY - r.top - r.height / 2) * 0.35;
      b.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    });
    b.addEventListener("pointerleave", () => (b.style.transform = ""));
  });
}

/* About: three layers drift at different speeds as you scroll */
const layers = $("#layers");
if (layers && !systemCalm && device.category !== "low") {
  const items = $$("[data-speed]", layers);
  let ticking = false;
  const move = () => {
    ticking = false;
    if (reduceMotion) return;
    const r = layers.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) return;
    const off = r.top + r.height / 2 - innerHeight / 2;
    items.forEach((it) => (it.style.transform = `translate3d(0, ${(off * Number(it.dataset.speed)).toFixed(1)}px, 0)`));
  };
  addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(move); } }, { passive: true });
  move();
}

/* ==========================================================================
   10. Analytics
   ========================================================================== */
trackBoiEvent({ type: "PAGE_VIEW", meta: { page: "home" } });
document.addEventListener("click", (e) => {
  const a = e.target.closest("[data-track]");
  if (a) trackBoiEvent({ type: a.dataset.track, meta: { platform: a.dataset.platform, ...(a.dataset.song ? { song: a.dataset.song } : {}) } });
});

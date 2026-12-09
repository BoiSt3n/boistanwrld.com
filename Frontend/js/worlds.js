/**
 * BOI ST#N — Seven Worlds (preview)
 * Intro on every visit, shared rain modulated per world, guide character
 * states, world navigation, letters, signups and live content from the API.
 * No libraries. Everything degrades: no JS = static page, reduced motion = no glides.
 */
import { trackBoiEvent } from "./analytics.js";
import { detectDeviceCapabilities } from "./ui-utils.js";

const API_BASE =
  ["localhost", "127.0.0.1", "::1"].includes(location.hostname)
    ? "http://localhost:4000"
    : "https://api.boistanwrld.com";
window.BOI_API_BASE_URL ??= API_BASE;

const body = document.body;
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const device = detectDeviceCapabilities();
body.classList.add(`device-${device.category}`);

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/* ==========================================================================
   1. Intro — plays on every visit (brand rule). Tap, click or any key enters.
   ========================================================================== */
const INTRO_MS = 3000;
let introTimer;
function finishIntro() {
  if (body.classList.contains("intro-done")) return;
  clearTimeout(introTimer);
  body.classList.add("intro-done");
  body.classList.remove("is-intro");
  requestAnimationFrame(fitWordmark);
}
if (reduceMotion) {
  finishIntro();
} else {
  introTimer = setTimeout(finishIntro, INTRO_MS);
  $("#intro").addEventListener("click", finishIntro);
  addEventListener("keydown", finishIntro, { once: true });
}

/* ==========================================================================
   2. Wordmark sits behind the head, like a name written on the wall
   ========================================================================== */
const wordmark = $("#wordmark");
const figure = $("#figure");
function fitWordmark() {
  if (!wordmark || !figure) return;
  const hero = wordmark.parentElement.getBoundingClientRect();
  const fig = figure.getBoundingClientRect();
  if (!fig.height) return;

  // Fill most of the frame width (measure the text, not the block)
  wordmark.style.fontSize = "100px";
  const natural = document.getElementById("wordmark-text").getBoundingClientRect().width || 1;
  const wide = innerWidth >= 960;
  const size = Math.min((hero.width * (wide ? 0.88 : 0.94) * 100) / natural, hero.height * 0.36);
  wordmark.style.fontSize = `${size}px`;

  // The figure image is cropped so its top edge is the top of the head.
  const headTop = fig.top - hero.top;
  const markHeight = wordmark.getBoundingClientRect().height;
  const overlap = fig.height * (wide ? 0.3 : 0.17);
  const minTop = wide ? 150 : 120;
  const top = Math.max(minTop, headTop + overlap - markHeight);
  wordmark.style.top = `${top}px`;
}
figure?.complete ? fitWordmark() : figure?.addEventListener("load", fitWordmark);
document.fonts?.ready.then(fitWordmark);
let resizeRaf;
addEventListener("resize", () => {
  cancelAnimationFrame(resizeRaf);
  resizeRaf = requestAnimationFrame(fitWordmark);
});

/* ==========================================================================
   3. Shared rain — one canvas, each world modulates it
   ========================================================================== */
const MOODS = {
  //        density speed length slant alpha  r    g    b   pulse
  home:    { d: 1.0, s: 1.0, l: 1.0, a: 0.10, o: 0.32, c: [235, 220, 190], p: 0 },
  music:   { d: 1.0, s: 1.1, l: 1.0, a: 0.12, o: 0.34, c: [230, 205, 150], p: 1 },   // rhythm
  gallery: { d: 0.4, s: 0.25, l: 0.6, a: 0.04, o: 0.18, c: [235, 225, 205], p: 0 },  // slows, stills
  videos:  { d: 0.8, s: 0.9, l: 2.0, a: 0.06, o: 0.22, c: [220, 215, 205], p: 0 },   // motion blur streaks
  merch:   { d: 0.15, s: 0.6, l: 0.8, a: 0.05, o: 0.08, c: [255, 240, 210], p: 0 },  // daylight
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
function drawRain(now) {
  const { ctx, cur, target } = rain;
  if (!ctx) return;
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
  if (rain.running) requestAnimationFrame(drawRain);
}
function startRain() {
  if (rain.running || !rain.ctx) return;
  rain.running = true;
  t0 = performance.now();
  requestAnimationFrame(drawRain);
}
function stopRain() { rain.running = false; }
setupRain();
if (reduceMotion) {
  // One still frame of rain texture, no movement
  rain.cur = { ...MOODS.home, c: [...MOODS.home.c] };
  drawRain(performance.now());
} else {
  startRain();
  document.addEventListener("visibilitychange", () => (document.hidden ? stopRain() : startRain()));
}
addEventListener("resize", () => {
  clearTimeout(rain.resizeTimer);
  rain.resizeTimer = setTimeout(() => {
    setupRain();
    if (reduceMotion) drawRain(performance.now());
  }, 200);
});

/* ==========================================================================
   4. Active world — modulates mood, nav, progress and the guide's idle pose
   ========================================================================== */
const WORLD_ORDER = ["home", "music", "gallery", "videos", "merch", "shows", "letters", "about"];
const worlds = $$("main > .world");
const guide = $("#guide");
let current = "home";

function setWorld(name) {
  if (!name || name === current) return;
  current = name;
  body.dataset.world = name;
  rain.target = MOODS[name] || MOODS.home;
  worlds.forEach((w) => w.classList.toggle("is-active", w.dataset.world === name));
  $$("[data-go]").forEach((a) => a.classList.toggle("is-current", a.dataset.go === name));
  guide.dataset.characterState = `idle-${name}`;
  body.classList.toggle("past-hero", name !== "home");
  const i = WORLD_ORDER.indexOf(name);
  $("#progress-count").textContent = `${String(i).padStart(2, "0")} / 07`;
  $("#progress-fill").style.width = `${(i / 7) * 100}%`;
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
   5. Navigation — the guide walks you into the next world
   ========================================================================== */
const menu = $("#menu");
const menuBtn = $("#menu-btn");
function toggleMenu(open = menu.hidden) {
  menu.hidden = !open;
  menuBtn.setAttribute("aria-expanded", String(open));
  body.classList.toggle("menu-open", open);
  if (open) menu.querySelector("a")?.focus();
}
menuBtn.addEventListener("click", () => toggleMenu());
addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !menu.hidden) { toggleMenu(false); menuBtn.focus(); }
});

let walkTimer;
function walk() {
  if (reduceMotion) return;
  body.classList.remove("is-walking");
  void body.offsetWidth; // restart the animation
  body.classList.add("is-walking");
  clearTimeout(walkTimer);
  walkTimer = setTimeout(() => body.classList.remove("is-walking"), 1150);
}

function go(name) {
  const target = name === "home" ? $("#home") : document.getElementById(name);
  if (!target) return;
  if (!menu.hidden) toggleMenu(false);
  if (name !== current && name !== "join") walk();
  target.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
  history.replaceState(null, "", name === "home" ? location.pathname : `#${name}`);
}
document.addEventListener("click", (e) => {
  const link = e.target.closest("[data-go]");
  if (!link) return;
  e.preventDefault();
  go(link.dataset.go);
});
// The idle guide always brings you home — his "come back to me" gesture
guide.addEventListener("click", () => go("home"));

/* ==========================================================================
   6. Letters & Journal
   ========================================================================== */
let letters = [];
let theme = "all";
let shown = null;
async function loadLetters() {
  try {
    const res = await fetch("letters.json");
    if (!res.ok) return;
    letters = await res.json();
  } catch { /* keep the letter already in the HTML */ }
}
function pickLetter() {
  const pool = theme === "all" ? letters : letters.filter((l) => l.theme === theme);
  if (!pool.length) return;
  let next = pool[Math.floor(Math.random() * pool.length)];
  if (pool.length > 1 && next === shown) next = pool[(pool.indexOf(next) + 1) % pool.length];
  shown = next;
  const card = $("#letter");
  card.classList.add("is-turning");
  setTimeout(() => {
    $("#letter-no").textContent = `Letter No. ${next.id}`;
    $("#letter-theme").textContent = next.theme;
    $("#letter-text").textContent = next.letter;
    card.classList.remove("is-turning");
  }, reduceMotion ? 0 : 280);
}
$("#letter-next").addEventListener("click", pickLetter);
$("#themes").addEventListener("click", (e) => {
  const btn = e.target.closest(".theme");
  if (!btn) return;
  theme = btn.dataset.theme;
  $$(".theme").forEach((b) => b.classList.toggle("is-on", b === btn));
  pickLetter();
});
$("#letter-share").addEventListener("click", async () => {
  const text = `"${$("#letter-text").textContent}" — BOI ST#N`;
  const url = "https://boistanwrld.com/#letters";
  try {
    if (navigator.share) await navigator.share({ text, url });
    else {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      $("#letter-share").textContent = "Copied";
      setTimeout(() => ($("#letter-share").textContent = "Share"), 1600);
    }
    trackBoiEvent({ type: "SHARE", entity: "Letter", entityId: String(shown?.id ?? 1) });
  } catch { /* share sheet dismissed */ }
});
loadLetters();

/* ==========================================================================
   7. Signups (newsletter, merch waitlist)
   ========================================================================== */
$$("form.signup").forEach((form) => {
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const status = $(".signup-status", form);
    const email = form.email.value.trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      status.textContent = "Please enter a valid email address.";
      form.email.focus();
      return;
    }
    const btn = $("button", form);
    btn.disabled = true;
    status.textContent = "Sealing your letter…";
    try {
      const res = await fetch(`${API_BASE}/api/fans/subscribe`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          source: "worlds",
          tags: [form.dataset.tag],
          honeypot: form.honeypot.value,
        }),
      });
      if (!res.ok) throw new Error(String(res.status));
      status.textContent = "You're in. Watch your inbox.";
      form.reset();
      trackBoiEvent({ type: "FAN_SIGNUP", meta: { list: form.dataset.tag } });
    } catch {
      status.textContent = "That didn't go through. Please try again in a moment.";
    } finally {
      btn.disabled = false;
    }
  });
});

/* ==========================================================================
   8. Live content from the API (falls back to what's already in the HTML)
   ========================================================================== */
async function getJson(path) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);
  try {
    const res = await fetch(`${API_BASE}${path}`, { signal: ctrl.signal, credentials: "omit" });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};
const safeUrl = (u) => {
  try { const p = new URL(u, location.href); return ["https:", "http:"].includes(p.protocol) ? p.href : null; }
  catch { return null; }
};

function renderReleases(releases) {
  if (!Array.isArray(releases) || !releases.length) return;
  const grid = $("#release-grid");
  grid.replaceChildren(
    ...releases.slice(0, 4).map((r, i) => {
      const card = el("article", "release glass");
      const art = el("div", `release-art ${i % 2 ? "art-night" : "art-gold"}`);
      const cover = safeUrl(r.coverAsset?.secureUrl || r.coverAsset?.url);
      if (cover) {
        const img = el("img");
        img.src = cover; img.alt = r.coverAsset?.alt || `${r.title} cover art`;
        img.loading = "lazy"; img.decoding = "async";
        art.append(img);
      } else {
        art.append(el("span", null, (r.title || "").slice(0, 2).toUpperCase()));
      }
      const bodyEl = el("div", "release-body");
      if (r.subtitle) bodyEl.append(el("p", "eyebrow", r.subtitle));
      bodyEl.append(el("h3", null, r.title));
      if (r.description) bodyEl.append(el("p", null, r.description));
      card.append(art, bodyEl);
      return card;
    })
  );
}

function renderEvents(events) {
  if (!Array.isArray(events) || !events.length) return;
  const list = $("#show-list");
  list.replaceChildren(
    ...events.map((ev) => {
      const li = el("li", "show glass");
      const d = new Date(ev.startsAt);
      const date = el("div", "show-date");
      date.append(el("b", null, d.toLocaleDateString("en-GB", { day: "2-digit" })), el("span", null, d.toLocaleDateString("en-GB", { month: "short" })));
      const info = el("div");
      info.append(el("h3", null, ev.title), el("p", null, [ev.venue, ev.city, ev.country].filter(Boolean).join(" · ")));
      li.append(date, info);
      const url = safeUrl(ev.ticketUrl);
      if (url) {
        const a = el("a", "arrow-link", ev.status === "SOLD_OUT" ? "Sold out" : "Tickets ");
        a.href = url; a.target = "_blank"; a.rel = "noopener";
        if (ev.status !== "SOLD_OUT") a.append(el("span", null, "→"));
        a.addEventListener("click", () => trackBoiEvent({ type: "EVENT_INTEREST", entity: "Event", entityId: ev.id }));
        li.append(a);
      }
      return li;
    })
  );
}

function youtubeId(url) {
  const m = String(url || "").match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:embed\/|watch\?v=|shorts\/))([\w-]{11})/);
  return m ? m[1] : null;
}
function renderVideos(videos) {
  if (!Array.isArray(videos) || !videos.length) return;
  const list = $("#video-list");
  list.replaceChildren(
    ...videos.slice(0, 2).map((v) => {
      const card = el("article", "screen glass");
      const id = youtubeId(v.embedUrl);
      const frame = el(id ? "button" : "div", "screen-frame");
      if (id) {
        frame.type = "button";
        frame.setAttribute("aria-label", `Play ${v.title}`);
        const img = el("img");
        img.src = `https://img.youtube.com/vi/${id}/hqdefault.jpg`; img.alt = ""; img.loading = "lazy";
        frame.append(img, el("span", "play", "▶"));
        // Load the heavy player only when asked
        frame.addEventListener("click", () => {
          const iframe = el("iframe");
          iframe.src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&playsinline=1`;
          iframe.title = v.title;
          iframe.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
          iframe.allowFullscreen = true;
          frame.replaceChildren(iframe);
          trackBoiEvent({ type: "VIDEO_PLAY", entity: "Video", entityId: v.id });
        }, { once: true });
      } else {
        frame.append(el("span", "play", "▶"));
      }
      const info = el("div");
      info.append(el("p", "eyebrow", (v.type || "Visual letter").replace(/_/g, " ").toLowerCase()), el("h3", null, v.title));
      if (v.description) info.append(el("p", null, v.description));
      card.append(frame, info);
      return card;
    })
  );
}

async function loadLive() {
  const [home, videos] = await Promise.all([getJson("/api/public/home"), getJson("/api/public/videos?limit=4")]);
  if (home) {
    renderReleases(home.releases);
    renderEvents(home.upcomingEvents);
    const f = home.featuredRelease;
    if (f?.title) {
      $("#now-title").textContent = f.title;
      $("#now-sub").textContent = f.subtitle || "Now playing";
    }
  }
  if (videos) renderVideos(videos.data);
}
// Don't compete with the hero for bandwidth
("requestIdleCallback" in window ? requestIdleCallback : setTimeout)(loadLive, { timeout: 2500 });

/* ==========================================================================
   9. Analytics
   ========================================================================== */
trackBoiEvent({ type: "PAGE_VIEW", meta: { page: "worlds", device: device.category } });
document.addEventListener("click", (e) => {
  const a = e.target.closest("[data-track]");
  if (a) trackBoiEvent({ type: a.dataset.track, meta: { platform: a.dataset.platform } });
});

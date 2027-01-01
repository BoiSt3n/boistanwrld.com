/* /book: the request form, songs from /admin, and the press kit (photos, bio, ZIP).
 * The page ships with today's content in the HTML; if a request fails, that stays. */
import { makeZip } from "./zip.js";
import { trackBoiEvent } from "./analytics.js";
import { explainEmail } from "./email-hint.js";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const el = (tag, props = {}, ...children) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...children);
  return n;
};
/** A symbol screen readers skip, like the arrows after "Listen". */
const mark = (text) => { const s = el("span", { textContent: text }); s.setAttribute("aria-hidden", "true"); return s; };
const safeUrl = (u) => {
  try { const p = new URL(u, location.href); return p.protocol === "https:" || p.origin === location.origin ? p.href : null; }
  catch { return null; }
};
const ARTIST_SPOTIFY = "https://open.spotify.com/artist/65RvO7oWFGwEVzHTJmcHeg";
const INBOX = "boistnofficial@gmail.com";

/* ---------- The request form ---------- */
const form = $("#book-form");
const status = $("#book-status");
let kind = "show";

function setKind(next) {
  kind = next;
  $$(".kind button", form).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.kind === kind)));
  $$(".kind-fields", form).forEach((box) => { box.hidden = box.dataset.for !== kind; });
}
$$(".kind button", form).forEach((b) => b.addEventListener("click", () => setKind(b.dataset.kind)));
// /book#press, /book#collab or /book#show opens the form on that kind.
if (["show", "collab", "press"].includes(location.hash.slice(1))) {
  setKind(location.hash.slice(1));
  // No element has these ids, so the browser can't scroll there by itself.
  document.getElementById("request").scrollIntoView();
}

const LABELS = {
  name: "your name", email: "your email", message: "your message", kind: "the type of request",
  show_date: "the show date", city: "the city", venue: "the venue", work_url: "the link to your work",
  outlet: "the outlet", deadline: "the deadline",
};

function flag(field, message) {
  const input = form.elements[field];
  if (input) { input.setAttribute("aria-invalid", "true"); input.focus(); }
  status.textContent = message;
}

/** fetch that gives up after `ms`, so a weak connection never leaves "Sending…" up forever. */
async function send(url, init, ms = 15000) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), ms);
  try { return await fetch(url, { ...init, signal: stop.signal }); }
  finally { clearTimeout(timer); }
}

/* What's typed is kept for this tab, so Back, a reload or a dropped connection doesn't wipe it. */
const DRAFT = "boi-book-draft";
const FIELDS = ["name", "email", "message", "show_date", "city", "venue", "work_url", "outlet", "deadline"];
function keepDraft() {
  const d = { kind };
  for (const k of FIELDS) if (form.elements[k]?.value) d[k] = form.elements[k].value;
  try { sessionStorage.setItem(DRAFT, JSON.stringify(d)); } catch { /* storage blocked: nothing kept */ }
}
function dropDraft() {
  try { sessionStorage.removeItem(DRAFT); } catch { /* storage blocked */ }
}
function restoreDraft() {
  let d;
  try { d = JSON.parse(sessionStorage.getItem(DRAFT)); } catch { return; }
  if (!d || typeof d !== "object") return;
  if (["show", "collab", "press"].includes(d.kind) && !["show", "collab", "press"].includes(location.hash.slice(1))) setKind(d.kind);
  for (const k of FIELDS) if (typeof d[k] === "string" && form.elements[k] && !form.elements[k].value) form.elements[k].value = d[k];
}
restoreDraft();
form.addEventListener("input", keepDraft);
$$(".kind button", form).forEach((b) => b.addEventListener("click", keepDraft));

function values() {
  const f = form.elements;
  const out = { kind, name: f.name.value.trim(), email: f.email.value.trim(), message: f.message.value.trim(), honeypot: f.honeypot.value };
  const own = { show: ["show_date", "city", "venue"], collab: ["work_url"], press: ["outlet", "deadline"] }[kind];
  for (const k of own) if (f[k].value.trim()) out[k] = f[k].value.trim();
  return out;
}

form.addEventListener("input", (e) => e.target.removeAttribute?.("aria-invalid"));
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  $$("[aria-invalid]", form).forEach((x) => x.removeAttribute("aria-invalid"));
  const data = values();
  // A date only half typed reads as empty, and would be left off without a word.
  const half = { show: "show_date", press: "deadline" }[kind];
  if (half && form.elements[half].validity.badInput) return flag(half, `Finish ${LABELS[half]}, or clear it.`);
  if (!data.name) return flag("name", "Add your name.");
  if (!/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(data.email)) return flag("email", "Please enter a valid email address.");
  if (data.work_url && !/^https:\/\//.test(data.work_url)) return flag("work_url", "Links must start with https://");
  if (!data.message) return flag("message", "Tell me a little about it.");

  if (navigator.onLine === false) {
    status.textContent = "You're offline. What you wrote is kept here; tap Send when you're back online.";
    return;
  }
  const button = $(".book-send", form);
  button.disabled = true;
  status.textContent = "Sending…";
  try {
    const res = await send("/api/book", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
    const reply = await res.json().catch(() => ({}));
    if (res.status === 400 && reply.field === "email" && reply.reason && reply.reason !== "shape") {
      // A typo'd, throwaway or mail-less address: say which, and offer the fix for a typo.
      return explainEmail(status, reply, form.elements.email, {
        throwaway: "Please use an email you'll keep, so my reply reaches you.",
      });
    }
    if (res.status === 400 && reply.field) return flag(reply.field, `Please check ${LABELS[reply.field] ?? "the form"}.`);
    if (res.status === 429) { status.textContent = "Too many tries just now. Please try again later, or write to " + INBOX + "."; return; }
    if (!res.ok) throw new Error(String(res.status));
    trackBoiEvent({ type: "BOOKING_REQUEST", meta: { kind } });
    form.reset();
    dropDraft();
    setKind(kind);
    status.textContent = "";
    form.hidden = true;
    $("#book-sent").hidden = false;
    $("#sent-title").focus();
  } catch (err) {
    // A request that timed out may still have arrived. Sending again is safe: the server knows a repeat.
    status.textContent = err?.name === "AbortError"
      ? "The connection is slow, so I can't tell if that arrived. Tap Send again; it won't be sent twice."
      : `That didn't go through. What you wrote is kept here. Please try again, or write to ${INBOX}.`;
  } finally {
    button.disabled = false;
  }
});
$("#book-again").addEventListener("click", () => {
  $("#book-sent").hidden = true;
  form.hidden = false;
  form.elements.name.focus();
});

/* ---------- Songs (from /admin, newest first) ---------- */
function renderTracks(releases) {
  if (!Array.isArray(releases) || !releases.length) return;
  $("#book-tracks").replaceChildren(...releases.slice(0, 5).map((r) => {
    const url = safeUrl(r.spotify_url) || safeUrl(r.apple_url) || safeUrl(r.ytmusic_url) || ARTIST_SPOTIFY;
    const platform = safeUrl(r.spotify_url) ? "spotify" : safeUrl(r.apple_url) ? "apple-music" : safeUrl(r.ytmusic_url) ? "youtube-music" : "spotify";
    const a = el("a", { href: url, target: "_blank", rel: "noopener" },
      "Listen ", mark("→"), el("span", { className: "sr-only", textContent: ` to ${r.title}` }));
    Object.assign(a.dataset, { track: "STREAM_CLICK", platform, song: r.title });
    return el("li", {}, el("div", {}, el("b", { textContent: r.title }), ...(r.line ? [el("small", { textContent: r.line })] : [])), a);
  }));
}

/* ---------- Press kit ---------- */
let kitPhotos = $$("#kit-photos figure").map((f) => ({ full: $("a", f).href, alt: $("img", f).alt }));

function renderKit(kit) {
  if (!kit || typeof kit !== "object") return;
  if (kit.bio && kit.bio.trim()) {
    $("#book-bio").replaceChildren(...kit.bio.trim().split(/\n\s*\n/).map((p) => el("p", { textContent: p.trim() })));
  }
  $("#kit-credit").hidden = !kit.credit;
  if (kit.credit) $("#kit-credit").textContent = `Photos: ${kit.credit}`;
  const photos = (kit.photos || []).filter((p) => safeUrl(p.url) && safeUrl(p.full));
  if (!photos.length) return;
  kitPhotos = photos.map((p) => ({ full: p.full, alt: p.alt }));
  $("#kit-photos").replaceChildren(...photos.map((p, i) => {
    const download = `${p.full}${p.full.includes("?") ? "&" : "?"}download=BOI-STN-photo-${i + 1}.jpg`;
    return el("figure", {},
      el("img", { src: p.url, alt: p.alt, loading: "lazy", decoding: "async" }),
      el("a", { className: "book-link", href: download },
        "Download ", mark("↓"), el("span", { className: "sr-only", textContent: ` photo ${i + 1}` })));
  }));
}

function bioText() {
  const paragraphs = $$("#book-bio p").map((p) => p.textContent.trim()).filter(Boolean);
  const credit = $("#kit-credit").hidden ? "" : $("#kit-credit").textContent;
  return [
    "BOI ST#N · Press bio", "", ...paragraphs.flatMap((p) => [p, ""]),
    credit, "Website: https://boistanwrld.com", `Bookings and press: ${INBOX}`,
    "Spotify: " + ARTIST_SPOTIFY, "Instagram: https://www.instagram.com/lettersfromboistn", "",
  ].join("\r\n");
}

/** One press photo for the ZIP. Gives up after 90 seconds, so a stalled connection can't spin forever. */
async function photo(url) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 90_000);
  try {
    const res = await fetch(url, { credentials: "omit", signal: stop.signal });
    if (!res.ok) throw new Error(String(res.status));
    return { type: res.headers.get("content-type") || "", data: new Uint8Array(await res.arrayBuffer()) };
  } finally {
    clearTimeout(timer);
  }
}

$("#kit-zip").addEventListener("click", async (e) => {
  const button = e.currentTarget;
  const note = $("#kit-status");
  button.disabled = true;
  note.textContent = "Putting the press kit together…";
  try {
    const files = [{ name: "BOI-STN-bio.txt", data: new TextEncoder().encode(bioText()) }];
    for (const [i, p] of kitPhotos.entries()) {
      const { type, data } = await photo(p.full);
      const ext = type.includes("webp") ? "webp" : type.includes("png") ? "png" : "jpg";
      files.push({ name: `BOI-STN-photo-${i + 1}.${ext}`, data });
    }
    const url = URL.createObjectURL(new Blob([makeZip(files)], { type: "application/zip" }));
    const a = el("a", { href: url, download: "BOI-STN-press-kit.zip" });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    note.textContent = "Downloaded.";
    trackBoiEvent({ type: "PRESS_KIT_DOWNLOAD" });
  } catch {
    note.textContent = `The download didn't work. Please try again, or write to ${INBOX}.`;
  } finally {
    button.disabled = false;
  }
});

/* ---------- Load what /admin manages ---------- */
async function load() {
  const get = (url) => fetch(url, { credentials: "omit" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const [content, kit] = await Promise.all([get("/api/content"), get("/api/book")]);
  renderTracks(content?.releases);
  renderKit(kit);
}
load();

document.addEventListener("click", (e) => {
  const a = e.target.closest("[data-track]");
  if (a) trackBoiEvent({ type: a.dataset.track, meta: { platform: a.dataset.platform, ...(a.dataset.song ? { song: a.dataset.song } : {}) } });
});
trackBoiEvent({ type: "PAGE_VIEW", meta: { page: "book" } });

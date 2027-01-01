// The admin page. It talks to Supabase with the signed-in person's own token;
// the database's row-level security decides what that person may read or change.
// Everything from the database is written with textContent, never as HTML.
import { releaseButton, releaseDraft } from "./release-mail.js";
import { initStats } from "./stats.js";
import { initBook } from "./book-admin.js";
import { initSite } from "./site-admin.js";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const STORE = "boi-admin-session";
const SETUP = "boi-admin-code-setup";
// This browser's device key, given once the code is passed. With the password it stands in for the
// code (the database checks it). It is not a session: on its own it opens nothing.
const DEVICE = "boi-admin-device";
const PAGE = 50;
// A browser that has passed the code stays remembered until it goes this long without opening the admin.
const REMEMBER_MS = 14 * 24 * 60 * 60 * 1000;

let config, session = null, letters = [], categories = [], subscribers = [], editing = null, shownCount = PAGE;
let mailings = [], mailing = null;

const say = (message = "") => {
  const el = $("#notice");
  el.hidden = !message;
  el.textContent = "";
  if (!message) return;
  // Set the words a moment after showing the box, so screen readers announce them.
  requestAnimationFrame(() => { el.textContent = message; });
  // Don't pull a field the person is fixing off screen.
  if (!document.activeElement?.matches("input, textarea, select")) el.scrollIntoView({ block: "nearest" });
};

const stale = (s) => !!s?.seen && Date.now() - s.seen > REMEMBER_MS;

function save(next) {
  session = next && { ...next, seen: Date.now() };
  try {
    session ? localStorage.setItem(STORE, JSON.stringify(session)) : localStorage.removeItem(STORE);
  } catch { /* private browsing: stay signed in for this visit only */ }
}

const fromAuth = (data) => ({
  access: data.access_token,
  refresh: data.refresh_token,
  expires: Date.now() + (Number(data.expires_in) || 3600) * 1000,
});

const TRY_AGAIN = "The connection dropped or is too slow. Try again.";
const NOT_SURE = "The connection dropped or is too slow, so I can't tell if that saved. Check before you try again.";

/** fetch that gives up after `ms` (the reply's body included), so no button waits forever. */
async function within(url, init = {}, lost = TRY_AGAIN, ms = 30_000) {
  if (navigator.onLine === false) throw new Error("You're offline. Nothing was changed.");
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), ms);
  try {
    const res = await fetch(url, { ...init, signal: stop.signal });
    return { res, text: await res.text() };
  } catch {
    // "unsure": the change may have reached the database, so nothing it points at should be cleaned up.
    throw Object.assign(new Error(lost), { unsure: lost === NOT_SURE });
  } finally {
    clearTimeout(timer);
  }
}

async function call(path, { method = "GET", body, token, prefer } = {}) {
  const headers = { apikey: config.key, "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (prefer) headers.Prefer = prefer;
  // Reading and signing in are safe to repeat; anything else may have been saved before the reply was lost.
  const lost = method === "GET" || /^\/auth\/|\/rpc\/am_admin$/.test(path) ? TRY_AGAIN : NOT_SURE;
  const { res, text } = await within(`${config.url}${path}`, { method, headers, body: body && JSON.stringify(body) }, lost);
  let data = null, garbled = false;
  try { data = text ? JSON.parse(text) : null; } catch { garbled = true; } // a gateway's error page
  if (!res.ok || garbled) {
    const plain = `The server had a problem. ${lost === NOT_SURE ? "Check whether that saved before you try again." : "Try again in a minute."} (Code ${res.status})`;
    const unsure = lost === NOT_SURE && (res.ok || res.status >= 500);
    throw Object.assign(new Error(data?.msg || data?.message || data?.error_description || plain), { status: res.status, unsure });
  }
  return data;
}

const refreshed = async (s) =>
  fromAuth(await call("/auth/v1/token?grant_type=refresh_token", { method: "POST", body: { refresh_token: s.refresh } }));

const rpc = (name, body, access) => call(`/rest/v1/rpc/${name}`, { method: "POST", body: body ?? {}, token: access });
/** The database doesn't have this function yet (before migration 0014). */
const missing = (err) => err?.status === 404;

/** This browser's device key, if it has one that hasn't gone two weeks unused. */
function device() {
  try {
    const d = JSON.parse(localStorage.getItem(DEVICE));
    return d?.key && Date.now() - (d.seen ?? 0) <= REMEMBER_MS ? d : null;
  } catch { return null; }
}
function keepDevice(d) {
  try { d ? localStorage.setItem(DEVICE, JSON.stringify({ ...d, seen: Date.now() })) : localStorage.removeItem(DEVICE); }
  catch { /* storage blocked: the code will be asked next time */ }
}

/** Once the code is passed, give this browser a device key so next time the password is enough. */
async function rememberDevice(access) {
  if (!codePassed(access)) return;
  const sub = claims(access).sub;
  if (device()?.sub === sub) return;
  try { keepDevice({ key: await rpc("admin_remember_device", {}, access), sub }); }
  catch { /* not remembered: the code will be asked next time, nothing else changes */ }
}

/** After the password: if this browser's device key is still good, this session needs no code. */
async function trustDevice(access) {
  const d = device();
  if (!d || d.sub !== claims(access).sub) return false;
  try {
    const ok = (await rpc("admin_trust_session", { p_key: d.key }, access)) === true;
    keepDevice(ok ? d : null);
    return ok;
  } catch { return false; }
}

/** May this session act as admin? Asks the database, which applies the same rule everywhere. */
async function adminSession() {
  const access = await token();
  try { return (await rpc("am_admin", {}, access)) === true; }
  catch (err) {
    if (missing(err)) return codePassed(access); // before migration 0014: only the code counts
    throw err;
  }
}

// While the admin is open, tell the database about once an hour that this device is still in use,
// so its two weeks count from the last use, not the last sign-in.
let touched = Date.now();
function touchDevice() {
  const d = device();
  if (!d || !session || Date.now() - touched < 3_600_000) return;
  touched = Date.now();
  rpc("admin_trust_session", { p_key: d.key }, session.access).then(
    (ok) => { if (ok === true) keepDevice(d); else { keepDevice(null); rememberDevice(session?.access ?? ""); } },
    () => {},
  );
}

/** What this browser holds now (null: nothing; undefined: storage is blocked). */
function stored() {
  try { return JSON.parse(localStorage.getItem(STORE)); } catch { return undefined; }
}

/**
 * Ends a session on the server, so it can't be used again. `scope` "global" ends every
 * session of this account, on every phone and computer. False if the server couldn't be reached.
 */
async function revoke(s, scope = "local") {
  try {
    const live = s.expires - Date.now() < 60_000 ? await refreshed(s) : s;
    await call(`/auth/v1/logout?scope=${scope}`, { method: "POST", token: live.access });
    return true;
  } catch (err) {
    return [400, 401, 403, 404].includes(err.status); // those mean it had already ended
  }
}

const TWO_WEEKS = "It's been more than two weeks, so you'll need your code again.";
let refreshing = null;

async function token() {
  if (session?.locked) throw new Error("Please sign in again.");
  if (stale(session)) {
    const old = session;
    signedOut(TWO_WEEKS);
    await revoke(old);
    throw new Error(TWO_WEEKS);
  }
  if (session && Date.now() - (session.seen ?? 0) > 3_600_000) save(session);
  if (session && session.expires - Date.now() < 60_000) {
    let next;
    try {
      // Calls made together near expiry share one refresh, so the refresh token is spent once.
      refreshing ??= refreshed(session).finally(() => { refreshing = null; });
      next = await refreshing;
    } catch (err) {
      if (err.status && !stored()?.locked) signedOut("Your session ended. Please sign in again.");
      throw err;
    }
    if (session?.access === next.access) return session.access; // another caller already saved it
    // Sign out or Forget may have been tapped, here or in another tab, while we waited.
    if (!session || stored() === null) {
      await revoke(next);
      throw new Error("Please sign in again.");
    }
    if (session.locked || stored()?.locked) {
      save({ ...next, locked: true });
      throw new Error("Please sign in again.");
    }
    save(next);
  }
  if (!session) throw new Error("Please sign in again.");
  touchDevice();
  return session.access;
}

const rest = async (path, options = {}) => call(`/rest/v1/${path}`, { ...options, token: await token() });

async function all(path) {
  const rows = [];
  for (let offset = 0; ; offset += 1000) {
    const batch = await rest(`${path}&limit=1000&offset=${offset}`);
    rows.push(...batch);
    if (batch.length < 1000) return rows;
  }
}

/** busy() for a row of buttons that write the same thing: the others wait too. */
function oneAtATime(button, action) {
  const others = $$("button", button.closest(".actions") ?? button.parentElement).filter((b) => b !== button && !b.disabled);
  others.forEach((b) => (b.disabled = true));
  return busy(button, action).finally(() => others.forEach((b) => (b.disabled = false)));
}

/** Runs an action, shows what went wrong, and stops double taps. */
async function busy(button, action) {
  const held = button && document.activeElement === button;
  if (button) button.disabled = true;
  say();
  try { await action(); }
  catch (err) { say(err.message); }
  finally {
    if (button) button.disabled = false;
    // Disabling a button drops keyboard focus: hand it back, or to the heading if the view has changed.
    if (held && document.activeElement === document.body) {
      const to = button.offsetParent ? button : $("[data-panel]:not([hidden]) h1");
      if (to && to !== button) to.tabIndex = -1;
      to?.focus({ preventScroll: true });
    }
  }
}

function view(name) {
  for (const id of ["sign-in", "password", "code", "app"]) $(`#view-${id}`).hidden = id !== name;
  $("#sign-out").hidden = !["code", "app"].includes(name);
  $("#forget-device").hidden = name !== "app";
  $("#forget-all").hidden = name !== "app";
}

function showSignIn(message) {
  clearSetup();
  letters = []; subscribers = []; categories = []; mailings = []; mailing = null;
  view("sign-in");
  say(message);
}

function signedOut(message) {
  save(null);
  showSignIn(message);
}

/**
 * After a correct password: use the new session, and if this browser's device key is still good,
 * the database lets it in without the code. Any older session this browser still holds is ended.
 */
async function signIn(fresh) {
  const kept = session;
  session = null;
  if (kept) {
    // Signed out by the old admin page, which kept the session alive instead of ending it: use it
    // once to give this browser its device key (so no code is needed now), then end it for good.
    let live = kept;
    if (kept.locked && codePassed(kept.access) && !stale(kept) && !device() &&
        claims(kept.access).sub === claims(fresh.access).sub) {
      try {
        live = await refreshed(kept);
        await rememberDevice(live.access);
      } catch { /* that session was already over */ }
    }
    await revoke(live);
  }
  save(fresh);
  await trustDevice(fresh.access);
}

function tab(name) {
  $$("[data-panel]").forEach((p) => (p.hidden = p.dataset.panel !== name));
  // Move focus to the new view's heading so keyboards and screen readers follow along.
  const heading = $(`[data-panel="${name}"] h1`);
  if (heading && document.activeElement !== document.body) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
  $$(".tabs button").forEach((b) => {
    const parent = { editor: "letters", "mailing-editor": "mailings", "release-editor": "music", "video-editor": "videos", "show-editor": "shows", "request-view": "requests" }[name] ?? name;
    if (b.dataset.tab === parent) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
}

/* ---------- Second step: authenticator app code ---------- */
let factorId = null, afterCode = null;

function claims(access) {
  try { return JSON.parse(atob(access.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))); }
  catch { return {}; }
}

/** True once this session has passed the code. The database and server check this too. */
const codePassed = (access) => claims(access).aal === "aal2";

const codeApps = async () =>
  ((await call("/auth/v1/user", { token: await token() })).factors ?? []).filter((f) => f.factor_type === "totp");

// A half-finished setup is kept for this tab only, so switching to the authenticator
// app and back (which can reload the page) doesn't change the key.
function savedSetup() {
  try { return JSON.parse(sessionStorage.getItem(SETUP)); } catch { return null; }
}
function clearSetup() {
  try { sessionStorage.removeItem(SETUP); } catch { /* storage blocked: nothing was kept */ }
  factorId = null;
  $("#code-qr").removeAttribute("src");
  $("#code-link").removeAttribute("href");
  $("#code-secret").textContent = "";
}

/** Asks for the code (setting the app up first if there isn't one yet), then runs `next`. */
async function codeStep(factors, next) {
  const ready = factors.find((f) => f.status === "verified");
  let setup = null;
  if (!ready) {
    setup = savedSetup();
    if (!setup || !factors.some((f) => f.id === setup.id)) {
      for (const f of factors) await call(`/auth/v1/factors/${f.id}`, { method: "DELETE", token: await token() });
      const made = await call("/auth/v1/factors", {
        method: "POST", token: await token(),
        body: { factor_type: "totp", friendly_name: "BOI STN admin", issuer: "BOI STN admin" },
      });
      setup = { id: made.id, ...made.totp };
      try { sessionStorage.setItem(SETUP, JSON.stringify(setup)); } catch { /* kept on screen only */ }
    }
    $("#code-qr").src = setup.qr_code.startsWith("data:") ? setup.qr_code : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(setup.qr_code)}`;
    $("#code-link").href = setup.uri;
    $("#code-secret").textContent = setup.secret;
  }
  factorId = (ready ?? setup).id;
  afterCode = next;
  $("#code-title").textContent = ready ? "Enter your code" : "Set up your sign-in code";
  $("#code-setup").hidden = !!ready;
  $("#code-form").reset();
  view("code");
}

async function sendCode(code) {
  const path = `/auth/v1/factors/${factorId}`;
  const challenge = await call(`${path}/challenge`, { method: "POST", token: await token(), body: {} });
  save(fromAuth(await call(`${path}/verify`, { method: "POST", token: await token(), body: { challenge_id: challenge.id, code } })));
  clearSetup();
  await afterCode();
}

/** From a reset or invite email. With a code already set up, Supabase wants it before a password change. */
async function choosePassword() {
  const factors = await codeApps();
  if (factors.some((f) => f.status === "verified") && !codePassed(await token())) {
    return codeStep(factors, () => view("password"));
  }
  view("password");
}

async function enter() {
  const mine = await rest("admins?select=user_id");
  if (!mine.length) return signedOut("This account isn't an admin.");
  if (!(await adminSession())) return codeStep(await codeApps(), enter);
  await rememberDevice(await token());
  view("app");
  tab("letters");
  await Promise.all([loadCategories(), loadLetters()]);
  const waiting = Object.keys(letterDrafts()).length;
  if (waiting) say(`You have unsaved writing in ${waiting === 1 ? "a letter" : `${waiting} letters`}. Open it (or New letter) to carry on.`);
  book.refreshBadge();
  tidyPictures();
}

/* ---------- Letters ---------- */
async function loadLetters() {
  letters = await all("letters?select=*&order=created_at.desc,number.desc");
  renderLetters();
}

const when = (iso) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const isLive = (l) => ["published", "scheduled"].includes(l.status) && new Date(l.publish_at) <= new Date();
const statusText = (l) =>
  l.status === "scheduled" ? (isLive(l) ? "Published" : `Scheduled for ${when(l.publish_at)}`) : l.status[0].toUpperCase() + l.status.slice(1);
const categoryName = (slug) => categories.find((c) => c.slug === slug)?.name ?? slug;

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function renderLetters() {
  const q = $("#search").value.trim().toLowerCase();
  const status = $("#filter-status").value;
  const found = letters.filter((l) =>
    (!status || l.status === status) &&
    (!q || String(l.number) === q.replace("#", "") ||
      [l.body, l.title, l.category, ...l.tags].some((v) => v?.toLowerCase().includes(q))));
  $("#letter-count").textContent = `${found.length} of ${letters.length} letters`;
  $("#letter-list").replaceChildren(...found.slice(0, shownCount).map((l) => {
    const row = el("button", { type: "button", className: "row" },
      el("span", { textContent: l.title || l.body.slice(0, 90) }),
      el("small", { textContent: [l.number ? `No. ${l.number}` : "No number yet", categoryName(l.category), statusText(l), l.featured ? "Featured" : ""].filter(Boolean).join(" · ") }));
    row.addEventListener("click", () => openEditor(l));
    return el("li", {}, row);
  }));
  $("#more-letters").hidden = found.length <= shownCount;
}

const localInput = (iso) => {
  const d = new Date(iso);
  return new Date(d - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

/* ---------- Unsaved letter text ----------
 * Kept on this phone as you type, one per letter, so a failed save, a reload, Back, a closed tab
 * or an ended session never loses what you wrote. Cleared once that letter is saved. */
const LETTER_DRAFTS = "boi-admin-letter-drafts";
let savedValues = "";
const draftKey = () => editing?.id ?? "new";
function editorValues() {
  const f = $("#editor").elements;
  return { body: f.body.value, title: f.title.value, category: f.category.value, tags: f.tags.value, featured: f.featured.checked, publish_at: f.publish_at.value };
}
function letterDrafts() {
  try { const d = JSON.parse(localStorage.getItem(LETTER_DRAFTS)); return d && typeof d === "object" ? d : {}; }
  catch { return {}; }
}
function writeDrafts(drafts) {
  try {
    Object.keys(drafts).length ? localStorage.setItem(LETTER_DRAFTS, JSON.stringify(drafts)) : localStorage.removeItem(LETTER_DRAFTS);
  } catch { /* storage blocked or full: the text stays on screen */ }
}
function keepLetterDraft() {
  const drafts = letterDrafts();
  const now = editorValues();
  if (JSON.stringify(now) === savedValues) delete drafts[draftKey()];
  else drafts[draftKey()] = { ...now, at: Date.now() };
  writeDrafts(drafts);
}
function dropLetterDraft(key) {
  const drafts = letterDrafts();
  delete drafts[key];
  writeDrafts(drafts);
}
const unsaved = () => !$('[data-panel="editor"]').hidden && JSON.stringify(editorValues()) !== savedValues;

/** Puts back unsaved text for the letter just opened, if there is any. */
function restoreLetterDraft() {
  const d = letterDrafts()[draftKey()];
  $("#discard-draft").hidden = true;
  if (!d || typeof d.body !== "string") return;
  const form = $("#editor");
  form.elements.body.value = d.body;
  form.elements.title.value = d.title ?? "";
  if ([...form.category.options].some((o) => o.value === d.category)) form.category.value = d.category;
  form.tags.value = d.tags ?? "";
  form.featured.checked = Boolean(d.featured);
  form.publish_at.value = d.publish_at ?? "";
  if (JSON.stringify(editorValues()) === savedValues) return dropLetterDraft(draftKey());
  preview();
  $("#discard-draft").hidden = false;
  say(`Brought back what you were writing (${when(new Date(d.at).toISOString())}). It isn't saved yet.`);
}

let letterOpens = 0; // tells a late reply that another letter is on screen now

function showLetterState(letter) {
  $("#editor-title").textContent = letter ? (letter.number ? `Letter No. ${letter.number}` : "Draft letter") : "New letter";
  $("#editor-state").textContent = letter ? `Now: ${statusText(letter)}` : "Not saved yet.";
  $$("[data-existing]").forEach((b) => (b.hidden = !letter));
}

function openEditor(letter) {
  editing = letter;
  letterOpens += 1;
  const form = $("#editor");
  form.reset();
  const choices = categories.filter((c) => !c.archived || c.slug === letter?.category);
  form.category.replaceChildren(...choices.map((c) => el("option", { value: c.slug, textContent: c.name })));
  if (letter) {
    form.elements.body.value = letter.body;
    form.elements.title.value = letter.title ?? "";
    form.category.value = letter.category;
    form.tags.value = letter.tags.join(", ");
    form.featured.checked = letter.featured;
    if (letter.status === "scheduled") form.publish_at.value = localInput(letter.publish_at);
  }
  showLetterState(letter);
  preview();
  say();
  tab("editor");
  scrollTo(0, 0);
  savedValues = JSON.stringify(editorValues());
  restoreLetterDraft();
}

function preview() {
  const form = $("#editor");
  $("#preview-meta").textContent = `Letter No. ${editing?.number ?? "—"} · ${categoryName(form.category.value)}`;
  $("#preview-body").textContent = form.elements.body.value;
}

async function saveLetter(status) {
  const form = $("#editor");
  const text = form.elements.body.value;
  if (!text.trim()) throw new Error("Write the letter first.");
  const row = {
    body: text,
    title: form.elements.title.value.trim() || null,
    category: form.category.value,
    tags: form.tags.value.split(",").map((t) => t.trim()).filter(Boolean),
    featured: form.featured.checked,
    status,
  };
  if (status === "scheduled") {
    const at = new Date(form.publish_at.value);
    if (!(at > new Date())) throw new Error("Pick a publish date and time in the future.");
    row.publish_at = at.toISOString();
  }
  // Re-saving a live letter keeps its original date; a draft being published goes out now.
  if (status === "published" && editing && !isLive(editing)) row.publish_at = new Date().toISOString();

  const key = draftKey(), opened = letterOpens, sent = JSON.stringify(editorValues());
  const [saved] = await rest(editing ? `letters?id=eq.${editing.id}` : "letters", {
    method: editing ? "PATCH" : "POST", body: row, prefer: "return=representation",
  });
  if (!saved) throw new Error("Nothing was saved. Sign in again and retry.");
  letters = editing ? letters.map((l) => (l.id === saved.id ? saved : l)) : [saved, ...letters];
  renderLetters();
  const done = {
    published: "Published. It can take a few minutes to show on the site.",
    scheduled: `Scheduled for ${when(saved.publish_at)}.`,
    draft: "Draft saved. It is not on the site.",
    archived: "Archived. It is off the site.",
  }[status];
  // The reply can be slow. Never replace what is on screen now, or what was typed meanwhile, with what was sent.
  if (opened !== letterOpens || $('[data-panel="editor"]').hidden) {
    const { at, ...kept } = letterDrafts()[key] ?? {};
    if (JSON.stringify(kept) === sent) dropLetterDraft(key);
    return say(done);
  }
  dropLetterDraft(key);
  if (JSON.stringify(editorValues()) === sent) {
    openEditor(saved);
    return say(done);
  }
  editing = saved;
  savedValues = sent;
  showLetterState(saved);
  preview();
  keepLetterDraft();
  say(`${done} What you typed since isn't saved yet.`);
}

async function removeLetter() {
  if (!confirm("Delete this letter for good? This can't be undone. Archive hides it and keeps it.")) return;
  const { id } = editing, opened = letterOpens; // another letter may be open when the reply lands
  const gone = await rest(`letters?id=eq.${id}`, { method: "DELETE", prefer: "return=representation" });
  if (!gone.length) throw new Error("Nothing was deleted. Sign in again and retry.");
  letters = letters.filter((l) => l.id !== id);
  dropLetterDraft(id);
  renderLetters();
  if (opened === letterOpens) tab("letters");
  say("Letter deleted.");
}

/* ---------- Downloads ---------- */
function download(name, type, content) {
  const link = el("a", { href: URL.createObjectURL(new Blob([content], { type })), download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
const today = () => new Date().toISOString().slice(0, 10);
const byNumber = () => [...letters].sort((a, b) => (a.number ?? Infinity) - (b.number ?? Infinity));

function exportLetters(kind) {
  if (kind === "json") return download(`letters-${today()}.json`, "application/json", JSON.stringify(byNumber(), null, 2));
  const md = byNumber().map((l) =>
    `## ${l.number ? `Letter No. ${l.number}` : "Draft"}${l.title ? ` - ${l.title}` : ""}\n\n_${categoryName(l.category)} · ${l.status}_\n\n${l.body}\n`).join("\n");
  download(`letters-${today()}.md`, "text/markdown", `# BOI ST#N letters\n\n${md}`);
}

/* ---------- Categories ---------- */
async function loadCategories() {
  categories = await rest("letter_categories?select=*&order=position,name");
  renderCategories();
  if (letters.length) renderLetters();
}

function renderCategories() {
  $("#category-list").replaceChildren(...categories.map((c) => {
    const name = el("input", { value: c.name, maxLength: 60, ariaLabel: `Name of ${c.name}` });
    const rename = el("button", { type: "button", className: "link", textContent: "Rename" });
    const hide = el("button", { type: "button", className: "link", textContent: c.archived ? "Restore" : "Retire" });
    const change = (button, patch) => busy(button, async () => {
      await rest(`letter_categories?slug=eq.${c.slug}`, { method: "PATCH", body: patch });
      await loadCategories();
      say("Saved.");
    });
    rename.addEventListener("click", () => name.value.trim() && change(rename, { name: name.value.trim() }));
    hide.addEventListener("click", () => change(hide, { archived: !c.archived }));
    return el("li", { className: "line" }, name, rename, hide);
  }));
}

async function addCategory(form) {
  const name = form.elements.name.value.trim();
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  if (!slug) throw new Error("Use letters or numbers in the name.");
  if (categories.some((c) => c.slug === slug)) throw new Error("That category already exists.");
  await rest("letter_categories", { method: "POST", body: { slug, name, position: Math.max(0, ...categories.map((c) => c.position)) + 1 } });
  form.reset();
  await loadCategories();
  say(`Added ${name}.`);
}

/* ---------- Subscribers ---------- */
const interests = (s) => ["letters", "music", "shows", "general"].filter((k) => s[`wants_${k}`]).join(", ");

// Sign-ups that never confirm are removed by a daily database job once this long has passed (migration 0016).
const WAIT_DAYS = 7;
const shortDay = (iso) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });

async function loadSubscribers() {
  subscribers = await all("subscribers?select=id,email,status,wants_letters,wants_music,wants_shows,wants_general,city,country,consent_at,created_at,confirmed_at,unsubscribed_at&order=created_at.desc");
  const count = (status) => subscribers.filter((s) => s.status === status).length;
  $("#subscriber-count").textContent = `${count("confirmed")} confirmed · ${count("pending")} waiting to confirm · ${count("unsubscribed")} unsubscribed`;
  // Confirmed fans first, then unsubscribed; anyone who hasn't confirmed gets their own list below.
  const kept = ["confirmed", "unsubscribed"].flatMap((status) => subscribers.filter((s) => s.status === status));
  $("#subscriber-list").replaceChildren(...kept.map((s) =>
    el("li", { className: "line" },
      el("span", { textContent: s.email }),
      el("small", { textContent: [s.status, interests(s), s.city, s.country].filter(Boolean).join(" · ") }))));
  const waiting = subscribers.filter((s) => s.status === "pending");
  $("#waiting").hidden = !waiting.length;
  $("#waiting-list").replaceChildren(...waiting.map((s) => {
    const after = shortDay(new Date(new Date(s.consent_at).getTime() + WAIT_DAYS * 86400_000).toISOString());
    // A former fan signed up again keeps their unsubscribe record: no Remove, they just go back.
    const before = Boolean(s.unsubscribed_at);
    const note = before ? `unsubscribed before · back to unsubscribed after ${after} if not confirmed` : `removed after ${after} if not confirmed`;
    const row = el("li", { className: "line" }, el("span", { textContent: s.email }));
    if (!before) {
      const remove = el("button", { type: "button", className: "link", textContent: "Remove" });
      remove.setAttribute("aria-label", `Remove ${s.email}`);
      remove.addEventListener("click", () => busy(remove, () => removeWaiting(s)));
      row.append(remove);
    }
    row.append(el("small", { textContent: [`signed up ${shortDay(s.consent_at)}`, note, s.city].filter(Boolean).join(" · ") }));
    return row;
  }));
}

async function removeWaiting(s) {
  if (!confirm(`Remove ${s.email}? They haven't confirmed, so they get nothing from you anyway.`)) return;
  // Only a sign-up still waiting can be removed; if they confirmed a moment ago, nothing happens.
  const gone = await rest(`subscribers?id=eq.${s.id}&status=eq.pending`, { method: "DELETE", prefer: "return=representation" });
  await loadSubscribers();
  if (gone.length) return say(`Removed ${s.email}.`);
  const now = subscribers.find((x) => x.id === s.id);
  say(now?.status === "confirmed" ? `${s.email} just confirmed, so they were kept.` : "Nothing was removed. Sign in again and retry.");
}

function exportSubscribers() {
  const keys = ["email", "status", "interests", "city", "country", "created_at", "confirmed_at"];
  // A leading = + - @ would run as a formula in a spreadsheet, so it gets an apostrophe.
  const cell = (v) => `"${String(v ?? "").replace(/^([=+\-@\t\r])/, "'$1").replaceAll('"', '""')}"`;
  const rows = subscribers.map((s) => keys.map((k) => cell(k === "interests" ? interests(s) : s[k])).join(","));
  download(`subscribers-${today()}.csv`, "text/csv", [keys.join(","), ...rows].join("\r\n"));
}

/* ---------- Pictures (covers, thumbnails, show photos) ---------- */
const lagosToday = () => new Date(Date.now() + 3600_000).toISOString().slice(0, 10);
const dayText = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
const pictureUrl = (path) => (path ? `${config.url}/storage/v1/object/public/media/${path}` : null);

/**
 * Shrinks a photo on the phone before upload: fast to send, fast for fans to load.
 * Keeps lowering quality, then size, until it's under the budget, so every phone gives
 * the same small result whatever it can encode.
 */
const PICTURE_BUDGET = 300 * 1024;
async function shrink(file, max, { budget = PICTURE_BUDGET, type: want, qualities = [0.8, 0.7, 0.6] } = {}) {
  if (!file.type.startsWith("image/")) throw new Error("That file isn't a picture.");
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error("That picture couldn't be opened. Try a JPG or PNG."); });
  const encode = (size, type, quality) => {
    const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
    const canvas = el("canvas", { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) });
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return new Promise((done) => canvas.toBlob(done, type, quality));
  };
  // Older iPhones can't make WebP and hand back a PNG instead: use JPEG there.
  const type = want ?? ((await encode(16, "image/webp", 0.8))?.type === "image/webp" ? "image/webp" : "image/jpeg");
  let best = null, bestSize = 0;
  for (let size = max; size >= 600; size = Math.round(size * 0.8)) {
    for (const quality of qualities) {
      const out = await encode(size, type, quality);
      if (!out) continue;
      if (!best || out.size < best.size) { best = out; bestSize = Math.min(1, size / Math.max(bitmap.width, bitmap.height)); }
      if (out.size <= budget) { best = out; bestSize = Math.min(1, size / Math.max(bitmap.width, bitmap.height)); break; }
    }
    if (best && best.size <= budget) break;
  }
  // What happened, in plain numbers, so a phone that misbehaves shows itself.
  lastShrink = `${kb(file.size)} ${file.type || "?"} ${bitmap.width}×${bitmap.height} → ${kb(best?.size ?? 0)} ${best?.type || "nothing"} ` +
    `${Math.round(bitmap.width * bestSize)}×${Math.round(bitmap.height * bestSize)}`;
  return best;
}
const kb = (n) => `${Math.round(n / 1024)} KB`;
let lastShrink = "";

async function uploadPicture(folder, file, max, options) {
  const picture = await shrink(file, max, options);
  const path = `${folder}/${crypto.randomUUID()}.${picture.type === "image/webp" ? "webp" : "jpg"}`;
  const failed = "The picture didn't upload. Nothing was saved. Try again.";
  const { res } = await within(`${config.url}/storage/v1/object/media/${path}`, {
    method: "POST",
    headers: { apikey: config.key, Authorization: `Bearer ${await token()}`, "Content-Type": picture.type, "cache-control": "31536000" },
    body: picture,
  }, failed, 120_000);
  if (!res.ok) throw new Error(failed);
  return path;
}

async function deletePicture(path) {
  if (!path) return;
  try {
    await fetch(`${config.url}/storage/v1/object/media/${path}`, {
      method: "DELETE", headers: { apikey: config.key, Authorization: `Bearer ${await token()}` },
    });
  } catch { /* an orphaned picture is harmless */ }
}

/** Deletes pictures nothing uses any more (left behind by an interrupted save, for example).
 *  Only files over an hour old, so an upload in progress is never touched. Runs once per sign-in. */
async function tidyPictures() {
  try {
    const [rel, vid, sh] = await Promise.all([
      rest("releases?select=cover_path"), rest("videos?select=thumbnail_path"), rest("shows?select=photo_path"),
    ]);
    const used = new Set([...rel.map((r) => r.cover_path), ...vid.map((v) => v.thumbnail_path), ...sh.map((x) => x.photo_path)].filter(Boolean));
    const hourAgo = Date.now() - 3600_000;
    for (const folder of ["releases", "videos", "shows"]) {
      const res = await fetch(`${config.url}/storage/v1/object/list/media`, {
        method: "POST",
        headers: { apikey: config.key, Authorization: `Bearer ${await token()}`, "Content-Type": "application/json" },
        body: JSON.stringify({ prefix: `${folder}/`, limit: 1000 }),
      });
      if (!res.ok) continue;
      for (const f of await res.json()) {
        const path = `${folder}/${f.name}`;
        if (!f.id || used.has(path) || Date.parse(f.created_at) > hourAgo) continue;
        await deletePicture(path);
      }
    }
  } catch { /* tidying is best-effort */ }
}

/* ---------- Songs, videos and shows: one editor pattern ---------- */
const youtubeId = (url) =>
  (String(url || "").match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:embed\/|watch\?(?:.*&)?v=|shorts\/|live\/))([\w-]{11})/) || [])[1] || null;
const https = (v) => (!v || /^https:\/\/[^\s<>"]+$/.test(v) ? v || null : undefined);

const KINDS = {
  release: {
    table: "releases", folder: "releases", picture: "cover_path", max: 1200, panel: "release-editor", list: "music",
    order: "release_date.desc.nullslast,created_at.desc", noun: "song",
    title: (r) => r ? r.title : "New song",
    status: (r) => [
      !r.release_date ? "Out now · release date not set" : r.release_date > lagosToday() ? `Comes out ${dayText(r.release_date)} · hidden until then` : `Out ${dayText(r.release_date)}`,
      r.cover_path ? "" : "no cover yet",
      [r.spotify_url, r.apple_url, r.ytmusic_url].filter(Boolean).length ? "" : "no links yet",
    ].filter(Boolean).join(" · "),
    fields: ["title", "line", "description", "release_date", "spotify_url", "apple_url", "ytmusic_url"],
    read(f) {
      const row = {
        title: f.title.value.trim(), line: f.line.value.trim() || null, description: f.description.value.trim() || null,
        release_date: f.release_date.value || null,
        spotify_url: https(f.spotify_url.value.trim()), apple_url: https(f.apple_url.value.trim()), ytmusic_url: https(f.ytmusic_url.value.trim()),
      };
      if (!row.title) return ["title", "Add the song's title."];
      // A new song without a date would go public at once, so a date is required for new ones.
      if (!row.release_date && !editingItem.release) return ["release_date", "Add the release date. Use today's date if it's already out."];
      for (const k of ["spotify_url", "apple_url", "ytmusic_url"]) if (row[k] === undefined) return [k, "Links must start with https://"];
      return row;
    },
  },
  video: {
    table: "videos", folder: "videos", picture: "thumbnail_path", max: 1280, panel: "video-editor", list: "videos",
    order: "published_on.desc,created_at.desc", noun: "video",
    title: (v) => v ? v.title : "New video",
    status: (v) => [v.published_on > lagosToday() ? `Shows from ${dayText(v.published_on)}` : dayText(v.published_on), v.thumbnail_path ? "your thumbnail" : "YouTube's thumbnail"].join(" · "),
    fields: ["title", "published_on"],
    fill(f, v) { f.youtube.value = v ? `https://youtu.be/${v.youtube_id}` : ""; if (!v) f.published_on.value = lagosToday(); },
    read(f) {
      const id = youtubeId(f.youtube.value.trim());
      if (!id) return ["youtube", "Paste the video's YouTube link."];
      const row = { youtube_id: id, title: f.title.value.trim(), published_on: f.published_on.value || lagosToday() };
      if (!row.title) return ["title", "Give the video a title."];
      return row;
    },
    fallback: (v) => (v ? `https://img.youtube.com/vi/${v.youtube_id}/hqdefault.jpg` : null),
  },
  show: {
    table: "shows", folder: "shows", picture: "photo_path", max: 1400, panel: "show-editor", list: "shows",
    order: "show_date.asc", noun: "show",
    title: (sh) => sh ? `${sh.city}, ${dayText(sh.show_date)}` : "New show",
    status: (sh) => [sh.kind, sh.venue, sh.ticket_url ? "tickets linked" : sh.details].filter(Boolean).join(" · "),
    fields: ["show_date", "city", "country", "venue", "kind", "ticket_url", "details", "clip_url"],
    read(f) {
      const row = {
        show_date: f.show_date.value, city: f.city.value.replace(/\s+/g, " ").trim(), country: f.country.value.trim() || null,
        venue: f.venue.value.trim() || null, kind: f.kind.value.trim() || "Show",
        ticket_url: https(f.ticket_url.value.trim()), details: f.details.value.trim() || null, clip_url: https(f.clip_url.value.trim()),
      };
      if (!row.show_date) return ["show_date", "Pick the date."];
      if (!row.city) return ["city", "Add the city."];
      for (const k of ["ticket_url", "clip_url"]) if (row[k] === undefined) return [k, "Links must start with https://"];
      return row;
    },
  },
};
const items = { release: [], video: [], show: [] };
const editingItem = { release: null, video: null, show: null };
const pending = { release: undefined, video: undefined, show: undefined }; // a new File, null to remove, undefined to keep
const formOf = (kind) => $(`#${kind}-form`);

async function loadItems(kind) {
  items[kind] = await rest(`${KINDS[kind].table}?select=*&order=${KINDS[kind].order}`);
  renderItems(kind);
}

function itemRow(kind, it) {
  const k = KINDS[kind];
  const pic = pictureUrl(it[k.picture]) || k.fallback?.(it);
  const row = el("button", { type: "button", className: "row" },
    ...(pic ? [el("img", { src: pic, alt: "", loading: "lazy" })] : []),
    el("span", { textContent: k.title(it) }),
    el("small", { textContent: k.status(it) }));
  row.addEventListener("click", () => openItem(kind, it));
  return el("li", {}, row);
}

function renderItems(kind) {
  if (kind === "release") $("#release-list").replaceChildren(...items.release.map((r) => itemRow("release", r)));
  if (kind === "video") $("#video-list").replaceChildren(...items.video.map((v) => itemRow("video", v)));
  if (kind === "show") {
    const today = lagosToday();
    const up = items.show.filter((sh) => sh.show_date >= today);
    const past = items.show.filter((sh) => sh.show_date < today).reverse();
    $("#upcoming-list").replaceChildren(...(up.length ? up.map((sh) => itemRow("show", sh)) : [el("li", { className: "line" }, el("small", { textContent: "Nothing booked. The site says the next departure is coming soon." }))]));
    $("#past-list").replaceChildren(...(past.length ? past.map((sh) => itemRow("show", sh)) : [el("li", { className: "line" }, el("small", { textContent: "Past shows land here by themselves." }))]));
    renderCities();
  }
}

function setPicture(kind, url) {
  const box = $(".picture", formOf(kind));
  $(".picture-preview", box).hidden = !url;
  if (url) $(".picture-preview", box).src = url;
  $(".picture-remove", box).hidden = !url || (pending[kind] === undefined && !editingItem[kind]?.[KINDS[kind].picture]) || pending[kind] === null;
}

const itemOpens = { release: 0, video: 0, show: 0 };
const formValues = (form) => JSON.stringify([...form.elements].filter((f) => f.type !== "file").map((f) => [f.value, f.checked]));

function openItem(kind, it) {
  const k = KINDS[kind];
  const form = formOf(kind);
  itemOpens[kind] += 1;
  editingItem[kind] = it;
  pending[kind] = undefined;
  form.reset();
  $$("[aria-invalid]", form).forEach((x) => x.removeAttribute("aria-invalid"));
  for (const f of k.fields) if (it && f in form.elements) form.elements[f].value = it[f] ?? "";
  k.fill?.(form.elements, it);
  setPicture(kind, it ? pictureUrl(it[k.picture]) || k.fallback?.(it) : null);
  $("[data-delete]", form).hidden = !it;
  $(`#${kind}-title`).textContent = k.title(it);
  $("[data-state]", form).textContent = it ? k.status(it) : "Not saved yet.";
  if (kind === "show") showAlertButton();
  if (kind === "release") releaseMailButton();
  say();
  tab(k.panel);
  scrollTo(0, 0);
}

async function saveItem(kind) {
  const k = KINDS[kind];
  const form = formOf(kind);
  $$("[aria-invalid]", form).forEach((x) => x.removeAttribute("aria-invalid"));
  const row = k.read(form.elements);
  if (Array.isArray(row)) {
    const [field, message] = row;
    form.elements[field].setAttribute("aria-invalid", "true");
    form.elements[field].focus();
    throw new Error(message);
  }
  const before = editingItem[kind];
  const oldPath = before?.[k.picture] ?? null;
  const uploading = Boolean(pending[kind]);
  const opened = itemOpens[kind], sent = formValues(form), chosen = pending[kind];
  if (pending[kind]) {
    const state = $("[data-state]", form), was = state.textContent;
    state.textContent = "Uploading the picture…";
    try { row[k.picture] = await uploadPicture(k.folder, pending[kind], k.max); }
    catch (err) { state.textContent = was; throw err; }
  } else if (pending[kind] === null) {
    row[k.picture] = null;
  }
  const [saved] = await rest(before ? `${k.table}?id=eq.${before.id}` : k.table, {
    method: before ? "PATCH" : "POST", body: row, prefer: "return=representation",
  });
  if (!saved) throw new Error("Nothing was saved. Sign in again and retry.");
  if (oldPath && oldPath !== saved[k.picture]) deletePicture(oldPath);
  const done = (kind === "release" && saved.release_date > lagosToday()
    ? `Saved. It stays hidden until ${dayText(saved.release_date)}.`
    : "Saved. It can take a minute to show on the site.") + (uploading && lastShrink ? ` Picture: ${lastShrink}.` : "");
  const here = () => opened === itemOpens[kind];
  if (here()) {
    // Remember the saved row now, so a second Save changes it and can't add a copy.
    editingItem[kind] = saved;
    if (pending[kind] === chosen) pending[kind] = undefined;
    $("[data-delete]", form).hidden = false;
    $(`#${kind}-title`).textContent = k.title(saved);
    $("[data-state]", form).textContent = k.status(saved);
  }
  try { await loadItems(kind); }
  catch { return say(`${done} The list couldn't refresh: open this tab again to see it.`); }
  if (!here() || $(`[data-panel="${k.panel}"]`).hidden) return say(done);
  if (formValues(form) !== sent) return say(`${done} What you changed since isn't saved yet.`);
  openItem(kind, saved);
  say(done);
}

async function deleteItem(kind) {
  const k = KINDS[kind];
  const it = editingItem[kind];
  if (!confirm(`Delete this ${k.noun}? This can't be undone.`)) return;
  const opened = itemOpens[kind];
  const gone = await rest(`${k.table}?id=eq.${it.id}`, { method: "DELETE", prefer: "return=representation" });
  if (!gone.length) throw new Error("Nothing was deleted. Sign in again and retry.");
  deletePicture(it[k.picture]);
  items[kind] = items[kind].filter((x) => x.id !== it.id);
  renderItems(kind);
  if (opened === itemOpens[kind]) tab(k.list);
  say(`Deleted.`);
  await loadItems(kind).catch(() => {});
}

/* ---------- Shows: where fans want you, and show alerts ---------- */
const cityKey = (c) => String(c || "").replace(/\s+/g, " ").trim().toLowerCase();
const fansIn = (city) => subscribers.filter((s) => s.status === "confirmed" && s.wants_shows && cityKey(s.city) === cityKey(city)).length;

function renderCities() {
  const counts = new Map();
  for (const s of subscribers) {
    if (s.status !== "confirmed" || !cityKey(s.city)) continue;
    const key = cityKey(s.city);
    const entry = counts.get(key) || { name: s.city.trim(), n: 0 };
    entry.n += 1;
    counts.set(key, entry);
  }
  const top = [...counts.values()].sort((a, b) => b.n - a.n).slice(0, 10);
  $("#city-note").textContent = top.length
    ? "Confirmed fans by the city they gave. Use these to plan where to go next."
    : "No cities yet. Fans add theirs with Bring me to your city on the site.";
  $("#city-list").replaceChildren(...top.map((c) => el("li", { className: "line" }, el("span", { textContent: c.name }), el("small", { textContent: people(c.n) }))));
}

function showAlertButton() {
  const sh = editingItem.show;
  const btn = $("#show-alert");
  btn.hidden = !sh || sh.show_date < lagosToday();
  if (btn.hidden) return;
  const n = fansIn(sh.city);
  btn.disabled = !n;
  btn.textContent = n ? `Email the ${people(n)} in ${sh.city}` : `No fans in ${sh.city} have signed up yet`;
}

async function showAlert() {
  const sh = editingItem.show;
  const when = new Date(`${sh.show_date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  // Plain facts only: Stanley writes the rest in the draft before he sends it.
  const body = [`${sh.kind || "Show"} in ${sh.city}${sh.venue ? `, at ${sh.venue}` : ""}.`, when + ".", sh.details || ""].filter(Boolean).join("\n");
  const [draft] = await rest("mailings", {
    method: "POST", prefer: "return=representation",
    body: {
      subject: `${sh.city}, ${when}`, body, audience: "shows", city: sh.city,
      button_label: sh.ticket_url ? "Get tickets" : null, button_url: sh.ticket_url || null,
    },
  });
  await loadMailings();
  openMailing(draft);
  say(`A draft is ready for the fans in ${sh.city}. Add your own words, send yourself a test, then send it.`);
}

/* ---------- Music: email subscribers about a song ---------- */
function releaseMailButton() {
  const btn = $("#release-mail");
  const { hidden, disabled, text } = releaseButton(editingItem.release, lagosToday());
  Object.assign(btn, { hidden, disabled, textContent: text });
}

async function releaseMail() {
  const [draft] = await rest("mailings", {
    method: "POST", prefer: "return=representation", body: releaseDraft(editingItem.release),
  });
  await loadMailings();
  openMailing(draft);
  say("A draft is ready. Check it, send yourself a test, then send it.");
}

/* ---------- Mailings ---------- */
const AUDIENCE = { all: "everyone", letters: "letters", music: "music news", shows: "show dates", general: "general news" };
const people = (n) => `${n} ${n === 1 ? "person" : "people"}`;
const audienceSize = (audience, city = "") =>
  subscribers.filter((s) => s.status === "confirmed" && (audience === "all" || s[`wants_${audience}`]) &&
    (!cityKey(city) || cityKey(s.city) === cityKey(city))).length;

function mailingStatus(m) {
  if (m.status === "draft") return m.city ? `Draft · fans in ${m.city}` : "Draft";
  if (m.status === "sent") return `Sent to ${people(m.sent_count)}${m.finished_at ? ` · ${when(m.finished_at)}` : ""}`;
  const progress = m.total == null ? `${m.sent_count} sent so far` : `${m.sent_count} of ${m.total} sent`;
  if (m.status === "sending") return `Sending · ${progress}`;
  return m.last_error === "quota" ? `Paused at today's email limit · ${progress}` : `Paused · ${progress}`;
}

async function loadMailings() {
  [mailings] = await Promise.all([
    rest("mailings?select=*&order=created_at.desc"),
    subscribers.length ? null : loadSubscribers(),
  ]);
  const n = audienceSize("all");
  $("#mailing-count").textContent = n === 1 ? "1 person has confirmed" : `${n} people have confirmed`;
  $("#mailing-list").replaceChildren(...mailings.map((m) => {
    const row = el("button", { type: "button", className: "row" },
      el("span", { textContent: m.subject }),
      el("small", { textContent: mailingStatus(m) }));
    row.addEventListener("click", () => openMailing(m));
    return el("li", {}, row);
  }));
}

let mailingOpens = 0; // tells a late reply that another mailing is on screen now

function openMailing(m) {
  mailing = m;
  mailingOpens += 1;
  const form = $("#mailing-form");
  form.reset();
  if (m) for (const k of ["subject", "body", "audience", "city", "button_label", "button_url"]) form.elements[k].value = m[k] ?? "";
  const locked = m && m.status !== "draft";
  $$("input, textarea", form).forEach((f) => { f.readOnly = locked; f.removeAttribute("aria-invalid"); });
  form.elements.audience.disabled = locked;
  $$("[data-draft]", form).forEach((b) => (b.hidden = locked));
  $("#mailing-delete").hidden = !m || locked;
  $("#mailing-continue").hidden = !(m && m.status === "paused") && !(m && m.status === "sending");
  $("#mailing-title").textContent = m ? (locked ? "Mailing" : "Draft mailing") : "New mailing";
  $("#mailing-state").textContent = m ? mailingStatus(m) : "Not saved yet.";
  mailingPreview();
  say();
  tab("mailing-editor");
  scrollTo(0, 0);
}

function mailingPreview() {
  const form = $("#mailing-form");
  const f = form.elements;
  $("#mail-preview-subject").textContent = f.subject.value.trim() || "Subject";
  $("#mail-preview-body").replaceChildren(...(f.body.value.trim() || "Your message").split(/\n\s*\n/).map((p) => el("p", { textContent: p })));
  const label = f.button_label.value.trim();
  $("#mail-preview-button").hidden = !label;
  $("#mail-preview-button").replaceChildren(el("span", { textContent: label }));
  if (!mailing || mailing.status === "draft") {
    $("#mailing-send").textContent = `Send to ${people(audienceSize(f.audience.value, f.city.value))}`;
  }
}

function mailingRow() {
  const f = $("#mailing-form").elements;
  const row = {
    subject: f.subject.value.trim(),
    body: f.body.value.trim(),
    audience: f.audience.value,
    city: f.city.value.replace(/\s+/g, " ").trim() || null,
    button_label: f.button_label.value.trim() || null,
    button_url: f.button_url.value.trim() || null,
  };
  const problem = (field, message) => {
    f[field].setAttribute("aria-invalid", "true");
    f[field].focus();
    throw new Error(message);
  };
  $$("[aria-invalid]", $("#mailing-form")).forEach((x) => x.removeAttribute("aria-invalid"));
  if (!row.subject) problem("subject", "Add a subject first.");
  if (!row.body) problem("body", "Write the message first.");
  if (!row.button_label !== !row.button_url) problem(row.button_label ? "button_url" : "button_label", "A button needs both its text and its link.");
  if (row.button_url && !/^https:\/\/[^\s<>"]+$/.test(row.button_url)) problem("button_url", "The button link must start with https://");
  return row;
}

async function saveMailing() {
  const row = mailingRow(), current = mailing, opened = mailingOpens;
  const [saved] = await rest(current ? `mailings?id=eq.${current.id}` : "mailings", {
    method: current ? "PATCH" : "POST", body: row, prefer: "return=representation",
  });
  if (!saved) throw new Error("Nothing was saved. It may have been sent already. Go back and check.");
  // On a slow line another mailing may be open by now: its next Save must not write over this one.
  const here = opened === mailingOpens;
  if (here) {
    mailing = saved;
    $("#mailing-delete").hidden = false;
    $("#mailing-title").textContent = "Draft mailing";
    $("#mailing-state").textContent = "Draft saved.";
  }
  return { saved, here };
}

async function sendCall(action, id = mailing.id) {
  const { res, text } = await within("/api/admin/mailing", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Admin-Token": await token() },
    body: JSON.stringify({ id, action }),
  }, action === "send"
    ? "The connection dropped while sending, so some emails may have gone out. Wait a minute, open Mailings to check, then tap Continue sending: nobody gets it twice."
    : TRY_AGAIN, 320_000); // the server may work for up to five minutes
  let data = {};
  try { data = JSON.parse(text); } catch { /* an error page, not our reply */ }
  if (res.ok) return data;
  throw new Error({
    unauthorized: "Your session ended. Please sign in again.",
    slow_down: "You've sent a lot of tests this hour. Try again in a bit.",
    quota: "You've hit today's email limit. Try again tomorrow.",
    incomplete: "The mailing is missing a subject, a message or a valid button link.",
    already_sent: "This mailing has already been sent.",
    busy: "This mailing is already sending. Give it a minute, then check again.",
  }[data.error] || (action === "send"
    ? `That didn't finish, so some emails may have gone out. Wait a minute, then tap Continue sending: nobody gets it twice. (Code ${res.status})`
    : `That didn't go through. Nothing was sent. (Code ${res.status}${data.error ? `: ${data.error}` : ""})`));
}

async function testMailing() {
  const { saved } = await saveMailing();
  const out = await sendCall("test", saved.id);
  say(`Test sent to ${out.to}. Check your inbox.`);
}

async function sendMailing() {
  const { here } = await saveMailing();
  if (!here) throw new Error("That draft was saved. You've opened another one since, so nothing was sent.");
  const count = audienceSize(mailing.audience, mailing.city);
  if (!count) throw new Error(mailing.city ? `Nobody in ${mailing.city} who chose ${AUDIENCE[mailing.audience]} is on the list yet.`
    : mailing.audience === "all" ? "Nobody has confirmed their email yet."
    : `Nobody on the list has chosen ${AUDIENCE[mailing.audience]} yet.`);
  if (!confirm(`Send "${mailing.subject}" to ${people(count)} now? This can't be undone.`)) return;
  await runSend();
}

async function runSend() {
  $("#mailing-state").textContent = "Sending…";
  const form = $("#mailing-form");
  form.setAttribute("aria-busy", "true");
  $("#mailing-fields").disabled = true;
  $("#mailing-back").disabled = true;
  let out;
  const id = mailing.id; // the tabs stay usable: opening another draft must not send that one
  try {
    out = await sendCall("send", id);
    // A very long list stops each run before the server's time limit; carry straight on.
    while (out.status === "paused" && !out.reason) out = await sendCall("send", id);
  } catch (err) {
    $("#mailing-state").textContent = ""; // not "Sending…" any more
    throw err;
  } finally {
    form.removeAttribute("aria-busy");
    $("#mailing-fields").disabled = false;
    $("#mailing-back").disabled = false;
  }
  await loadMailings();
  if (mailing?.id === id) openMailing(mailings.find((m) => m.id === id) ?? mailing);
  say(out.status === "sent" ? `Sent to ${people(out.sent)}.`
    : out.total == null ? "Nothing went out: something failed before sending started. Tap Continue sending to try again."
    : out.reason === "quota" ? `Sent to ${out.sent} of ${out.total}. You've hit today's email limit: tap Continue sending tomorrow and it picks up where it stopped.`
    : `Sent to ${out.sent} of ${out.total}, then it stopped. Tap Continue sending today for the rest. Nobody gets it twice.`);
}

async function deleteMailing() {
  if (!confirm("Delete this draft?")) return;
  const opened = mailingOpens;
  const gone = await rest(`mailings?id=eq.${mailing.id}`, { method: "DELETE", prefer: "return=representation" });
  if (!gone.length) throw new Error("Nothing was deleted. It may have been sent already.");
  await loadMailings();
  if (opened === mailingOpens) tab("mailings");
  say("Draft deleted.");
}

/* ---------- Wiring ---------- */
const showStats = initStats({ rest, all, el, say, busy, today: () => lagosToday() });
const book = initBook({ rest, el, say, busy, tab, uploadPicture, deletePicture, pictureUrl });
const site = initSite({ rest, el, say, busy, uploadPicture, deletePicture, pictureUrl });
$("#sign-in").addEventListener("submit", (e) => {
  e.preventDefault();
  const form = e.target;
  busy($("[type=submit]", form), async () => {
    await signIn(fromAuth(await call("/auth/v1/token?grant_type=password", {
      method: "POST", body: { email: form.email.value.trim(), password: form.password.value },
    })));
    form.reset();
    await enter();
  });
});

$("#forgot").addEventListener("click", (e) => busy(e.target, async () => {
  const email = $("#sign-in").email.value.trim();
  if (!email) throw new Error("Type your email above, then tap Forgot password.");
  await call(`/auth/v1/recover?redirect_to=${encodeURIComponent(`${location.origin}/admin`)}`, { method: "POST", body: { email } });
  say("If that email has an account, a reset link is on its way.");
}));

$("#new-password").addEventListener("submit", (e) => {
  e.preventDefault();
  busy($("button", e.target), async () => {
    await call("/auth/v1/user", { method: "PUT", token: await token(), body: { password: e.target.password.value } });
    e.target.reset();
    await enter();
    say("Password saved.");
  });
});

$("#code-form").addEventListener("submit", (e) => {
  e.preventDefault();
  busy($("button", e.target), () => sendCode(e.target.elements.code.value.trim()));
});

// Sign out ends the session on the server. A remembered browser keeps only its device key, which
// opens nothing without the password; with the password, no code is needed.
$("#sign-out").addEventListener("click", (e) => busy(e.target, async () => {
  const old = session;
  signedOut(device()
    ? "Signed out. This device is remembered, so next time you only need your password."
    : "Signed out.");
  if (old && !(await revoke(old))) {
    say("Signed out on this device. The server couldn't be reached to end the session, but nothing that opens the admin is left here.");
  }
}));

$("#forget-device").addEventListener("click", (e) => busy(e.target, async () => {
  const old = session, d = device();
  if (old && d) await rpc("admin_forget_device", { p_key: d.key }, await token()).catch(() => {});
  keepDevice(null);
  signedOut("Signed out and forgotten. Next time you'll need your code.");
  if (old && !(await revoke(old))) {
    say("This browser forgot you, but the server couldn't be reached to end the session. Change your password if that worries you.");
  }
}));

// For a lost or replaced phone: every remembered device, this one included, asks for the code next time.
$("#forget-all").addEventListener("click", (e) => busy(e.target, async () => {
  const old = session;
  const offline = new Error("Couldn't reach the server, so nothing was changed. Try again.");
  if (!old) throw offline;
  try { await rpc("admin_forget_devices", {}, await token()); }
  catch (err) { if (!missing(err)) throw offline; }
  if (!(await revoke(old, "global"))) {
    keepDevice(null);
    throw new Error("Every device key was cancelled, but the server couldn't end the open sessions. Try again.");
  }
  keepDevice(null);
  signedOut("Every device was forgotten. Next time, on any device, you'll need your password and your code.");
}));

// Signing out in one tab signs out the others.
window.addEventListener("storage", (e) => {
  if (e.key !== STORE) return;
  try { session = JSON.parse(e.newValue); } catch { session = null; }
  if (!session || session.locked) showSignIn("Signed out.");
});

$$(".tabs button").forEach((b) => b.addEventListener("click", () => {
  tab(b.dataset.tab);
  say();
  if (b.dataset.tab === "stats") showStats();
  if (b.dataset.tab === "subscribers") busy(null, loadSubscribers);
  if (b.dataset.tab === "mailings") busy(null, loadMailings);
  if (b.dataset.tab === "music") busy(null, () => loadItems("release"));
  if (b.dataset.tab === "videos") busy(null, () => loadItems("video"));
  if (b.dataset.tab === "shows") busy(null, async () => { await loadSubscribers(); await loadItems("show"); });
  if (b.dataset.tab === "requests") busy(null, book.loadRequests);
  if (b.dataset.tab === "press") busy(null, book.loadPress);
  if (b.dataset.tab === "about") busy(null, site.loadAbout);
  if (b.dataset.tab === "gallery") busy(null, site.loadGallery);
  if (b.dataset.tab === "links") busy(null, site.loadLinks);
}));

$("#new-letter").addEventListener("click", () => openEditor(null));
$("#back").addEventListener("click", () => { say(); tab("letters"); });
$("#search").addEventListener("input", () => { shownCount = PAGE; renderLetters(); });
$("#filter-status").addEventListener("change", () => { shownCount = PAGE; renderLetters(); });
$("#more-letters").addEventListener("click", () => { shownCount += PAGE; renderLetters(); });
$("#editor").addEventListener("input", () => { preview(); keepLetterDraft(); });
$("#editor").addEventListener("change", keepLetterDraft);
// Enter in a one-line box presses the form's first button, and that one is Publish.
$("#editor").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.target.tagName === "INPUT") e.preventDefault();
});
$("#discard-draft").addEventListener("click", () => {
  if (!confirm("Discard the unsaved changes and go back to the saved version?")) return;
  dropLetterDraft(draftKey());
  openEditor(editing);
  say("Unsaved changes discarded.");
});
// Most phones skip this, which is why the text is also kept as you type; computers ask before leaving.
addEventListener("beforeunload", (e) => { if (unsaved()) e.preventDefault(); });
$("#editor").addEventListener("submit", (e) => {
  e.preventDefault();
  const button = e.submitter;
  if (button) oneAtATime(button, () => saveLetter(button.value));
});
$("#delete").addEventListener("click", (e) => oneAtATime(e.target, removeLetter));
$("#export-json").addEventListener("click", () => exportLetters("json"));
$("#export-md").addEventListener("click", () => exportLetters("md"));
$("#export-csv").addEventListener("click", exportSubscribers);
for (const kind of Object.keys(KINDS)) {
  const form = formOf(kind);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    oneAtATime($("[type=submit]", form), () => saveItem(kind)).then(() => {
      // Releasing the row re-enables everything: put back the email buttons' own state.
      if (kind === "release") releaseMailButton();
      if (kind === "show") showAlertButton();
    });
  });
  $("[data-delete]", form).addEventListener("click", (e) => oneAtATime(e.target, () => deleteItem(kind)));
  $("input[type=file]", form).addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    pending[kind] = file;
    setPicture(kind, URL.createObjectURL(file));
    $(".picture-remove", form).hidden = false;
    $("[data-state]", form).textContent = "New picture chosen. Tap Save to keep it.";
  });
  $(".picture-remove", form).addEventListener("click", () => {
    pending[kind] = null;
    $("input[type=file]", form).value = "";
    $("input[type=file]", form).focus();
    setPicture(kind, KINDS[kind].fallback?.(editingItem[kind]) ?? null);
    $(".picture-remove", form).hidden = true;
    $("[data-state]", form).textContent = "Picture will be removed when you tap Save.";
  });
}
$("#new-release").addEventListener("click", () => openItem("release", null));
$("#new-video").addEventListener("click", () => openItem("video", null));
$("#new-show").addEventListener("click", () => openItem("show", null));
$$("[data-back]").forEach((b) => b.addEventListener("click", () => { say(); tab(b.dataset.back); }));
$("#show-alert").addEventListener("click", (e) => busy(e.target, showAlert));
$("#release-mail").addEventListener("click", (e) => busy(e.target, releaseMail));
$("#new-mailing").addEventListener("click", () => openMailing(null));
$("#mailing-back").addEventListener("click", () => { say(); tab("mailings"); busy(null, loadMailings); });
$("#mailing-form").addEventListener("input", mailingPreview);
$("#mailing-form").addEventListener("submit", (e) => e.preventDefault());
$("#mailing-save").addEventListener("click", (e) => oneAtATime(e.target, async () => { await saveMailing(); say("Draft saved."); }));
$("#mailing-test").addEventListener("click", (e) => oneAtATime(e.target, testMailing));
$("#mailing-send").addEventListener("click", (e) => oneAtATime(e.target, sendMailing));
$("#mailing-continue").addEventListener("click", (e) => oneAtATime(e.target, runSend));
$("#mailing-delete").addEventListener("click", (e) => oneAtATime(e.target, deleteMailing));
$("#add-category").addEventListener("submit", (e) => {
  e.preventDefault();
  busy($("button", e.target), () => addCategory(e.target));
});

/* ---------- Start ---------- */
async function start() {
  const { res, text } = await within("/api/config", {}, "The admin couldn't load. Check your connection and reload the page.");
  if (!res.ok) throw new Error("The admin isn't set up yet: the Supabase settings are missing on the server.");
  config = JSON.parse(text);

  // Reset and invite emails land here with the session after the #.
  const hash = new URLSearchParams(location.hash.slice(1));
  if (hash.get("access_token") || hash.get("error_description")) history.replaceState(null, "", location.pathname);
  let note = hash.get("error_description")
    ? "That link didn't work. It may have expired or been used already. Ask for a new one and use it straight away."
    : "";
  if (hash.get("access_token") && !note) {
    // Only password-reset and invite emails land here. A link from anywhere else is ignored, and the
    // token must be one Supabase accepts before it replaces the session this browser already has.
    const ok = ["recovery", "invite"].includes(hash.get("type")) &&
      await call("/auth/v1/user", { token: hash.get("access_token") }).then(() => true, () => false);
    if (ok) {
      const kept = stored();
      if (kept) await revoke(kept);
      session = null;
      save(fromAuth(Object.fromEntries(hash)));
      return choosePassword();
    }
    note = "That link didn't work. It may have expired or been used already. Ask for a new one and use it straight away.";
  }

  try { session = JSON.parse(localStorage.getItem(STORE)); } catch { session = null; }
  if (stale(session)) {
    const old = session;
    signedOut(TWO_WEEKS);
    return revoke(old);
  }
  if (!session || session.locked) { clearSetup(); view("sign-in"); return say(note); }
  await enter();
  if (note) say(note);
}

start().catch((err) => {
  if (session) view("sign-in");
  say(err.message);
});

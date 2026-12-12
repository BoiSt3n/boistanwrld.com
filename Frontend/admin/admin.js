// The admin page. It talks to Supabase with the signed-in person's own token;
// the database's row-level security decides what that person may read or change.
// Everything from the database is written with textContent, never as HTML.
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const STORE = "boi-admin-session";
const PAGE = 50;

let config, session = null, letters = [], categories = [], subscribers = [], editing = null, shownCount = PAGE;

const say = (message = "") => {
  const el = $("#notice");
  el.textContent = message;
  el.hidden = !message;
  if (message) el.scrollIntoView({ block: "nearest" });
};

function save(next) {
  session = next;
  try {
    next ? localStorage.setItem(STORE, JSON.stringify(next)) : localStorage.removeItem(STORE);
  } catch { /* private browsing: stay signed in for this visit only */ }
}

const fromAuth = (data) => ({
  access: data.access_token,
  refresh: data.refresh_token,
  expires: Date.now() + (Number(data.expires_in) || 3600) * 1000,
});

async function call(path, { method = "GET", body, token, prefer } = {}) {
  const headers = { apikey: config.key, "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (prefer) headers.Prefer = prefer;
  const res = await fetch(`${config.url}${path}`, { method, headers, body: body && JSON.stringify(body) });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw Object.assign(new Error(data?.msg || data?.message || data?.error_description || `Error ${res.status}`), { status: res.status });
  return data;
}

async function token() {
  if (session && session.expires - Date.now() < 60_000) {
    try {
      save(fromAuth(await call("/auth/v1/token?grant_type=refresh_token", { method: "POST", body: { refresh_token: session.refresh } })));
    } catch (err) {
      if (err.status) { signedOut("Your session ended. Please sign in again."); }
      throw err;
    }
  }
  if (!session) throw new Error("Please sign in again.");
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

/** Runs an action, shows what went wrong, and stops double taps. */
async function busy(button, action) {
  if (button) button.disabled = true;
  say();
  try { await action(); }
  catch (err) { say(err.message === "Failed to fetch" ? "No connection. Nothing was changed." : err.message); }
  finally { if (button) button.disabled = false; }
}

function view(name) {
  for (const id of ["sign-in", "password", "app"]) $(`#view-${id}`).hidden = id !== name;
  $("#sign-out").hidden = name !== "app";
}

function signedOut(message) {
  save(null);
  letters = []; subscribers = []; categories = [];
  view("sign-in");
  say(message);
}

function tab(name) {
  $$("[data-panel]").forEach((p) => (p.hidden = p.dataset.panel !== name));
  $$(".tabs button").forEach((b) => {
    if (b.dataset.tab === (name === "editor" ? "letters" : name)) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
}

async function enter() {
  const mine = await rest("admins?select=user_id");
  if (!mine.length) return signedOut("This account isn't an admin.");
  view("app");
  tab("letters");
  await Promise.all([loadCategories(), loadLetters()]);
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

function openEditor(letter) {
  editing = letter;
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
  $("#editor-title").textContent = letter ? (letter.number ? `Letter No. ${letter.number}` : "Draft letter") : "New letter";
  $("#editor-state").textContent = letter ? `Now: ${statusText(letter)}` : "Not saved yet.";
  $$("[data-existing]").forEach((b) => (b.hidden = !letter));
  preview();
  say();
  tab("editor");
  scrollTo(0, 0);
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

  const [saved] = await rest(editing ? `letters?id=eq.${editing.id}` : "letters", {
    method: editing ? "PATCH" : "POST", body: row, prefer: "return=representation",
  });
  if (!saved) throw new Error("Nothing was saved. Sign in again and retry.");
  letters = editing ? letters.map((l) => (l.id === saved.id ? saved : l)) : [saved, ...letters];
  openEditor(saved);
  renderLetters();
  say({
    published: "Published. It can take a few minutes to show on the site.",
    scheduled: `Scheduled for ${when(saved.publish_at)}.`,
    draft: "Draft saved. It is not on the site.",
    archived: "Archived. It is off the site.",
  }[status]);
}

async function removeLetter() {
  if (!confirm("Delete this letter for good? This can't be undone. Archive hides it and keeps it.")) return;
  const gone = await rest(`letters?id=eq.${editing.id}`, { method: "DELETE", prefer: "return=representation" });
  if (!gone.length) throw new Error("Nothing was deleted. Sign in again and retry.");
  letters = letters.filter((l) => l.id !== editing.id);
  renderLetters();
  tab("letters");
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

async function loadSubscribers() {
  subscribers = await all("subscribers?select=email,status,wants_letters,wants_music,wants_shows,wants_general,city,country,created_at,confirmed_at&order=created_at.desc");
  const count = (status) => subscribers.filter((s) => s.status === status).length;
  $("#subscriber-count").textContent = `${count("confirmed")} confirmed · ${count("pending")} waiting to confirm · ${count("unsubscribed")} unsubscribed`;
  $("#subscriber-list").replaceChildren(...subscribers.map((s) =>
    el("li", { className: "line" },
      el("span", { textContent: s.email }),
      el("small", { textContent: [s.status, interests(s), s.city, s.country].filter(Boolean).join(" · ") }))));
}

function exportSubscribers() {
  const keys = ["email", "status", "interests", "city", "country", "created_at", "confirmed_at"];
  // A leading = + - @ would run as a formula in a spreadsheet, so it gets an apostrophe.
  const cell = (v) => `"${String(v ?? "").replace(/^([=+\-@\t\r])/, "'$1").replaceAll('"', '""')}"`;
  const rows = subscribers.map((s) => keys.map((k) => cell(k === "interests" ? interests(s) : s[k])).join(","));
  download(`subscribers-${today()}.csv`, "text/csv", [keys.join(","), ...rows].join("\r\n"));
}

/* ---------- Wiring ---------- */
$("#sign-in").addEventListener("submit", (e) => {
  e.preventDefault();
  const form = e.target;
  busy($("[type=submit]", form), async () => {
    save(fromAuth(await call("/auth/v1/token?grant_type=password", {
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

$("#sign-out").addEventListener("click", (e) => busy(e.target, async () => {
  try { await call("/auth/v1/logout?scope=local", { method: "POST", token: await token() }); }
  finally { signedOut("Signed out."); }
}));

$$(".tabs button").forEach((b) => b.addEventListener("click", () => {
  tab(b.dataset.tab);
  say();
  if (b.dataset.tab === "subscribers") busy(null, loadSubscribers);
}));

$("#new-letter").addEventListener("click", () => openEditor(null));
$("#back").addEventListener("click", () => { say(); tab("letters"); });
$("#search").addEventListener("input", () => { shownCount = PAGE; renderLetters(); });
$("#filter-status").addEventListener("change", () => { shownCount = PAGE; renderLetters(); });
$("#more-letters").addEventListener("click", () => { shownCount += PAGE; renderLetters(); });
$("#editor").addEventListener("input", preview);
$("#editor").addEventListener("submit", (e) => {
  e.preventDefault();
  const button = e.submitter;
  if (button) busy(button, () => saveLetter(button.value));
});
$("#delete").addEventListener("click", (e) => busy(e.target, removeLetter));
$("#export-json").addEventListener("click", () => exportLetters("json"));
$("#export-md").addEventListener("click", () => exportLetters("md"));
$("#export-csv").addEventListener("click", exportSubscribers);
$("#add-category").addEventListener("submit", (e) => {
  e.preventDefault();
  busy($("button", e.target), () => addCategory(e.target));
});

/* ---------- Start ---------- */
async function start() {
  const res = await fetch("/api/config");
  if (!res.ok) throw new Error("The admin isn't set up yet: the Supabase settings are missing on the server.");
  config = await res.json();

  // Reset and invite emails land here with the session after the #.
  const hash = new URLSearchParams(location.hash.slice(1));
  if (hash.get("access_token") || hash.get("error_description")) history.replaceState(null, "", location.pathname);
  if (hash.get("error_description")) { view("sign-in"); return say(hash.get("error_description")); }
  if (hash.get("access_token")) {
    save(fromAuth(Object.fromEntries(hash)));
    if (["recovery", "invite"].includes(hash.get("type"))) return view("password");
    return enter();
  }

  try { session = JSON.parse(localStorage.getItem(STORE)); } catch { session = null; }
  if (!session) return view("sign-in");
  await enter();
}

start().catch((err) => {
  if (session) view("sign-in");
  say(err.message);
});

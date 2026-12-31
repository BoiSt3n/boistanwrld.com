// Requests and Press kit tabs. Reads and writes with the signed-in admin's token;
// row-level security is the access control. Everything from the database is written with
// textContent, never as HTML, and only https links become clickable.
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const KIND = { show: "Show", collab: "Collaboration", press: "Press" };
const STATUS = { new: "New", replied: "Replied", closed: "Closed" };
const MAX_PHOTOS = 12;

export function initBook({ rest, el, say, busy, tab, uploadPicture, deletePicture, pictureUrl }) {
  let requests = [], filter = "new", open = null, photos = [];

  const when = (iso) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  const day = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  const https = (u) => (/^https:\/\/[^\s<>"]+$/.test(u || "") ? u : null);
  const where = (r) => (r.kind === "show" ? [r.city, r.show_date && day(r.show_date)] : r.kind === "press" ? [r.outlet] : [r.work_url && "link to their work"]).filter(Boolean).join(", ");

  /* ---------- Requests ---------- */
  async function refreshBadge() {
    try {
      const fresh = await rest("booking_requests?select=id&status=eq.new&limit=100");
      $("#request-badge").textContent = fresh.length ? ` (${fresh.length})` : "";
    } catch { /* the badge is a nicety */ }
  }

  async function loadRequests() {
    const only = filter === "all" ? "" : `&status=eq.${filter}`;
    requests = await rest(`booking_requests?select=*&order=created_at.desc&limit=200${only}`);
    renderRequests();
    refreshBadge();
  }

  function renderRequests() {
    $$("#request-filter button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.status === filter)));
    if (!requests.length) {
      const none = { new: "No new requests.", replied: "Nothing marked as replied.", closed: "Nothing closed yet.", all: "No requests yet. They arrive from /book." }[filter];
      return $("#request-list").replaceChildren(el("li", { className: "line" }, el("small", { textContent: none })));
    }
    $("#request-list").replaceChildren(...requests.map((r) => {
      const row = el("button", { type: "button", className: "row" },
        el("span", { textContent: `${KIND[r.kind]} · ${r.name}` }),
        el("small", { textContent: [when(r.created_at), where(r), filter === "all" ? STATUS[r.status] : ""].filter(Boolean).join(" · ") }));
      row.addEventListener("click", () => openRequest(r));
      return el("li", {}, row);
    }));
  }

  function openRequest(r) {
    open = r;
    $("#request-title").textContent = `${KIND[r.kind]} request from ${r.name}`;
    $("#request-meta").textContent = `${STATUS[r.status]} · received ${when(r.created_at)}`;
    const facts = [
      ["Email", r.email],
      ["Show date", r.show_date && day(r.show_date)], ["City", r.city], ["Venue or event", r.venue],
      ["Their work", r.work_url], ["Outlet", r.outlet], ["Deadline", r.deadline && day(r.deadline)],
    ].filter(([, v]) => v);
    $("#request-facts").replaceChildren(...facts.flatMap(([k, v]) => {
      const link = k === "Their work" && https(v);
      const value = link ? el("a", { href: link, target: "_blank", rel: "noopener noreferrer", textContent: v }) : document.createTextNode(v);
      return [el("dt", { textContent: k }), el("dd", {}, value)];
    }));
    $("#request-message").textContent = r.message;
    // The address was checked on the way in; encoding it keeps "?" or "&" from adding to the email.
    const to = encodeURIComponent(r.email).replace(/%40/g, "@");
    const subject = encodeURIComponent(`Re: your ${KIND[r.kind].toLowerCase()} request`);
    $("#request-reply").href = `mailto:${to}?subject=${subject}`;
    $("#request-replied").hidden = r.status !== "new";
    $("#request-close").hidden = r.status === "closed";
    $("#request-reopen").hidden = r.status === "new";
    say();
    tab("request-view");
    scrollTo(0, 0);
  }

  async function setStatus(status) {
    const [saved] = await rest(`booking_requests?id=eq.${open.id}`, { method: "PATCH", body: { status }, prefer: "return=representation" });
    if (!saved) throw new Error("Nothing was changed. Sign in again and retry.");
    openRequest(saved);
    refreshBadge();
    say(`Marked as ${STATUS[status].toLowerCase()}.`);
  }

  async function deleteRequest() {
    if (!confirm(`Delete the request from ${open.name}? This can't be undone.`)) return;
    const gone = await rest(`booking_requests?id=eq.${open.id}`, { method: "DELETE", prefer: "return=representation" });
    if (!gone.length) throw new Error("Nothing was deleted. Sign in again and retry.");
    tab("requests");
    await loadRequests();
    say("Deleted.");
  }

  $$("#request-filter button").forEach((b) => b.addEventListener("click", () => {
    filter = b.dataset.status;
    busy(null, loadRequests);
  }));
  $("#request-replied").addEventListener("click", (e) => busy(e.target, () => setStatus("replied")));
  $("#request-close").addEventListener("click", (e) => busy(e.target, () => setStatus("closed")));
  $("#request-reopen").addEventListener("click", (e) => busy(e.target, () => setStatus("new")));
  $("#request-delete").addEventListener("click", (e) => busy(e.target, deleteRequest));
  $('[data-panel="request-view"] [data-back]').addEventListener("click", () => busy(null, loadRequests));

  /* ---------- Press kit ---------- */
  const pressForm = $("#press-form");

  async function loadPress() {
    const [[kit], list] = await Promise.all([
      rest("press_kit?select=bio,photo_credit"),
      rest("press_photos?select=*&order=sort.asc,created_at.asc"),
    ]);
    pressForm.elements.bio.value = kit?.bio ?? "";
    pressForm.elements.photo_credit.value = kit?.photo_credit ?? "";
    $("[data-state]", pressForm).textContent = "";
    photos = list;
    renderPhotos();
  }

  async function savePress() {
    const bio = pressForm.elements.bio.value.replace(/\r\n?/g, "\n").trim() || null;
    const photo_credit = pressForm.elements.photo_credit.value.replace(/\s+/g, " ").trim() || null;
    const [saved] = await rest("press_kit?id=eq.true", { method: "PATCH", body: { bio, photo_credit }, prefer: "return=representation" });
    if (!saved) throw new Error("Nothing was saved. Sign in again and retry.");
    $("[data-state]", pressForm).textContent = "Saved. It can take a minute to show on /book.";
  }

  function renderPhotos() {
    $("#press-add").disabled = photos.length >= MAX_PHOTOS;
    $("#press-photo-state").textContent = photos.length >= MAX_PHOTOS ? `That's ${MAX_PHOTOS} photos, the most the kit holds. Remove one to add another.` : "";
    if (!photos.length) {
      return $("#press-list").replaceChildren(el("li", { className: "line" }, el("small", { textContent: "No photos yet, so /book shows three from the gallery." })));
    }
    $("#press-list").replaceChildren(...photos.map((p, i) => {
      const alt = el("input", { value: p.alt, maxLength: 200 });
      const save = el("button", { type: "button", textContent: "Save description" });
      const up = el("button", { type: "button", textContent: "Move up", disabled: i === 0 });
      const down = el("button", { type: "button", textContent: "Move down", disabled: i === photos.length - 1 });
      const remove = el("button", { type: "button", className: "danger", textContent: "Remove" });
      save.addEventListener("click", () => busy(save, () => saveAlt(p, alt)));
      up.addEventListener("click", () => busy(up, () => swap(i, i - 1)));
      down.addEventListener("click", () => busy(down, () => swap(i, i + 1)));
      remove.addEventListener("click", () => busy(remove, () => removePhoto(p)));
      return el("li", { className: "photo-row" },
        el("img", { src: pictureUrl(p.path), alt: "", loading: "lazy" }),
        el("label", {}, `Photo ${i + 1}: what it shows (read aloud to blind visitors)`, alt),
        el("div", { className: "actions" }, save, up, down, remove));
    }));
  }

  async function saveAlt(p, input) {
    const alt = input.value.replace(/\s+/g, " ").trim();
    if (!alt) { input.setAttribute("aria-invalid", "true"); input.focus(); throw new Error("Describe the photo in a few words."); }
    const [saved] = await rest(`press_photos?id=eq.${p.id}`, { method: "PATCH", body: { alt }, prefer: "return=representation" });
    if (!saved) throw new Error("Nothing was saved. Sign in again and retry.");
    p.alt = saved.alt;
    say("Description saved.");
  }

  async function swap(a, b) {
    const [x, y] = [photos[a], photos[b]];
    // Give every photo its place in the list first, so ties from older photos can't get stuck.
    await Promise.all(photos.map((p, i) => (p.sort === i ? null : rest(`press_photos?id=eq.${p.id}`, { method: "PATCH", body: { sort: i } }))));
    await rest(`press_photos?id=eq.${x.id}`, { method: "PATCH", body: { sort: b } });
    await rest(`press_photos?id=eq.${y.id}`, { method: "PATCH", body: { sort: a } });
    await loadPress();
  }

  async function removePhoto(p) {
    if (!confirm("Remove this photo from the press kit?")) return;
    const gone = await rest(`press_photos?id=eq.${p.id}`, { method: "DELETE", prefer: "return=representation" });
    if (!gone.length) throw new Error("Nothing was removed. Sign in again and retry.");
    deletePicture(p.path);
    deletePicture(p.full_path);
    await loadPress();
    say("Removed.");
  }

  async function addPhoto(file) {
    if (photos.length >= MAX_PHOTOS) throw new Error(`The press kit holds ${MAX_PHOTOS} photos. Remove one to add another.`);
    const state = $("#press-photo-state");
    state.textContent = "Preparing the photo…";
    const full = await uploadPicture("press", file, 2400, { budget: 3_500_000, type: "image/jpeg", qualities: [0.9, 0.85, 0.8] });
    let path;
    try {
      state.textContent = "Uploading…";
      path = await uploadPicture("press", file, 1400);
      const sort = photos.reduce((m, p) => Math.max(m, p.sort), -1) + 1;
      const [saved] = await rest("press_photos", {
        method: "POST", body: { path, full_path: full, alt: "BOI ST#N", sort }, prefer: "return=representation",
      });
      if (!saved) throw new Error("Nothing was saved. Sign in again and retry.");
    } catch (err) {
      // Unsure whether the row was saved: keep the files, or a saved photo would lose its pictures.
      if (!err.unsure) {
        deletePicture(full);
        deletePicture(path);
      }
      throw err;
    }
    await loadPress();
    state.textContent = "Added. Now describe what the photo shows, and tap Save description.";
    $("#press-list li:last-child input")?.focus();
  }

  pressForm.addEventListener("submit", (e) => { e.preventDefault(); busy($("[type=submit]", pressForm), savePress); });
  $("#press-add").addEventListener("change", (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (file) busy(e.target, () => addPhoto(file).catch((err) => { $("#press-photo-state").textContent = ""; throw err; }));
  });

  return { loadRequests, loadPress, refreshBadge };
}

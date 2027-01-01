// About, Gallery and Links tabs. Reads and writes with the signed-in admin's token;
// row-level security is the access control. Everything is written with textContent or as input values.
const $ = (sel, root = document) => root.querySelector(sel);

const MAX_LINES = 6, MAX_LINKS = 12, MAX_PHOTOS = 60;

export function initSite({ rest, el, say, busy, uploadPicture, deletePicture, pictureUrl }) {
  const fileUrl = (path) => (!path ? null : path.startsWith("/") ? path : pictureUrl(path));
  const flag = (input, message) => { input.setAttribute("aria-invalid", "true"); input.focus(); throw new Error(message); };
  const clearFlags = (root) => root.querySelectorAll("[aria-invalid]").forEach((x) => x.removeAttribute("aria-invalid"));
  const oneLine = (v) => v.replace(/\s+/g, " ").trim();
  // What a form holds. Compared with what was last loaded or saved, it tells typing that isn't saved yet.
  const typedIn = (root) => JSON.stringify([...root.querySelectorAll("input, textarea")].map((f) => f.value));
  const KEPT = "Your unsaved changes are still here.";

  /** An editable list of rows (About lines, links): add, remove, move up. */
  function rowList(list, max, addButton, makeRow) {
    const renumber = () => {
      [...list.children].forEach((li, i) => { li.querySelector("[data-up]").disabled = i === 0; });
      addButton.disabled = list.children.length >= max;
    };
    const add = (value) => {
      const li = makeRow(value);
      const up = el("button", { type: "button", textContent: "Move up" });
      up.dataset.up = "";
      const remove = el("button", { type: "button", className: "danger", textContent: "Remove" });
      up.addEventListener("click", () => { li.previousElementSibling?.before(li); renumber(); up.focus(); });
      remove.addEventListener("click", () => {
        const next = li.nextElementSibling || li.previousElementSibling;
        li.remove(); renumber();
        (next?.querySelector("input") || addButton).focus();
      });
      li.append(el("div", { className: "actions" }, up, remove));
      list.append(li);
      renumber();
      return li;
    };
    addButton.addEventListener("click", () => add(null).querySelector("input").focus());
    return { fill: (values) => { list.replaceChildren(); values.forEach(add); renumber(); } };
  }

  /* ---------- About ---------- */
  const aboutForm = $("#about-form");
  const lines = rowList($("#pillar-list"), MAX_LINES, $("#add-pillar"), (p) => el("li", {},
    el("div", { className: "grid" },
      el("label", {}, "Title", el("input", { name: "title", maxLength: 60, value: p?.title ?? "" })),
      el("label", {}, "Line", el("input", { name: "line", maxLength: 200, value: p?.line ?? "" })))));

  let aboutShown = null, linksShown = null; // null until the form has loaded

  async function loadAbout() {
    const [about] = await rest("site_about?select=lede,pillars");
    if (!about) throw new Error("The About text isn't set up in the database yet.");
    if (aboutShown !== null && typedIn(aboutForm) !== aboutShown) return void ($("[data-state]", aboutForm).textContent = KEPT);
    aboutForm.elements.lede.value = about.lede;
    lines.fill(about.pillars || []);
    aboutShown = typedIn(aboutForm);
    $("[data-state]", aboutForm).textContent = "";
  }

  async function saveAbout() {
    if (aboutShown === null) throw new Error("The About text didn't load, so nothing was saved. Open About again first.");
    clearFlags(aboutForm);
    const sent = typedIn(aboutForm);
    const ledeBox = aboutForm.elements.lede;
    const lede = ledeBox.value.replace(/\r\n?/g, "\n").trim();
    if (!lede) flag(ledeBox, "Write the intro.");
    const pillars = [];
    for (const li of $("#pillar-list").children) {
      const [title, line] = ["title", "line"].map((n) => li.querySelector(`[name=${n}]`));
      const t = oneLine(title.value), l = oneLine(line.value);
      if (!t && !l) continue; // an empty row is simply left out
      if (!t) flag(title, "Give this line a title.");
      if (!l) flag(line, "Write the line under this title.");
      pillars.push({ title: t, line: l });
    }
    const [saved] = await rest("site_about?id=eq.true", { method: "PATCH", body: { lede, pillars }, prefer: "return=representation" });
    if (!saved) throw new Error("Nothing was saved. Sign in again and retry.");
    const same = typedIn(aboutForm) === sent;
    if (same) lines.fill(saved.pillars);
    aboutShown = same ? typedIn(aboutForm) : sent;
    $("[data-state]", aboutForm).textContent = "Saved. It can take a minute to show on the site.";
  }
  aboutForm.addEventListener("submit", (e) => { e.preventDefault(); busy($("[type=submit]", aboutForm), saveAbout); });

  /* ---------- Links ---------- */
  const linksForm = $("#links-form");
  const links = rowList($("#link-list"), MAX_LINKS, $("#add-link"), (l) => el("li", {},
    el("div", { className: "grid" },
      el("label", {}, "Name", el("input", { name: "label", maxLength: 40, value: l?.label ?? "", placeholder: "Instagram" })),
      el("label", {}, "Link", el("input", { name: "url", type: "url", inputMode: "url", maxLength: 500, value: l?.url ?? "", placeholder: "https://" })))));

  async function loadLinks() {
    const rows = await rest("social_links?select=label,url&order=sort.asc");
    if (linksShown !== null && typedIn(linksForm) !== linksShown) return void ($("[data-state]", linksForm).textContent = KEPT);
    links.fill(rows);
    linksShown = typedIn(linksForm);
    $("[data-state]", linksForm).textContent = "";
  }

  async function saveLinks() {
    if (linksShown === null) throw new Error("Your links didn't load, so nothing was saved. Open Links again first.");
    clearFlags(linksForm);
    const sent = typedIn(linksForm);
    const out = [];
    for (const li of $("#link-list").children) {
      const [label, url] = ["label", "url"].map((n) => li.querySelector(`[name=${n}]`));
      const name = oneLine(label.value), link = url.value.trim();
      if (!name && !link) continue;
      if (!name) flag(label, "Give the link a name, like Instagram.");
      if (!/^https:\/\/[^\s<>"]+$/.test(link)) flag(url, "Links must start with https://");
      out.push({ label: name, url: link });
    }
    if (!out.length && !confirm("Save with no links? The footer will go back to the links built into the site.")) return;
    const saved = await rest("rpc/save_social_links", { method: "POST", body: { p_links: out } });
    const same = typedIn(linksForm) === sent;
    if (same) links.fill(saved);
    linksShown = same ? typedIn(linksForm) : sent;
    $("[data-state]", linksForm).textContent = "Saved. It can take a minute to show on the site.";
  }
  linksForm.addEventListener("submit", (e) => { e.preventDefault(); busy($("[type=submit]", linksForm), saveLinks); });

  /* ---------- Gallery ---------- */
  const galleryForm = $("#gallery-form");
  let photos = [];

  async function loadGallery() {
    photos = await rest("gallery_photos?select=*&order=sort.asc,created_at.asc");
    renderGallery();
  }

  function renderGallery() {
    $("[type=submit]", galleryForm).disabled = photos.length >= MAX_PHOTOS;
    if (!photos.length) {
      return $("#gallery-list").replaceChildren(el("li", { className: "line" }, el("small", { textContent: "No photos here, so the site shows the photos built into it." })));
    }
    const typed = new Map([...document.querySelectorAll("#gallery-list input")].filter((x) => x.value !== x.defaultValue).map((x) => [x.dataset.id, x.value]));
    $("#gallery-list").replaceChildren(...photos.map((p, i) => {
      const alt = el("input", { defaultValue: p.alt, maxLength: 200 });
      alt.dataset.id = p.id;
      if (typed.has(String(p.id))) alt.value = typed.get(String(p.id));
      const save = el("button", { type: "button", textContent: "Save description" });
      const up = el("button", { type: "button", textContent: "Move up", disabled: i === 0 });
      const down = el("button", { type: "button", textContent: "Move down", disabled: i === photos.length - 1 });
      const remove = el("button", { type: "button", className: "danger", textContent: "Remove" });
      save.addEventListener("click", () => busy(save, () => saveAlt(p, alt)));
      up.addEventListener("click", () => busy(up, () => swap(i, i - 1)));
      down.addEventListener("click", () => busy(down, () => swap(i, i + 1)));
      remove.addEventListener("click", () => busy(remove, () => removePhoto(p)));
      const kind = p.bw_path && p.colour_path ? "black and white, then colour" : p.bw_path ? "black and white only" : "colour, fades in from grey";
      return el("li", { className: "photo-row" },
        el("img", { src: fileUrl(p.bw_path || p.colour_path), alt: "", loading: "lazy" }),
        el("label", {}, `Photo ${i + 1} (${kind}): what it shows`, alt),
        el("div", { className: "actions" }, save, up, down, remove));
    }));
  }

  async function saveAlt(p, input) {
    const alt = oneLine(input.value);
    if (!alt) flag(input, "Describe the photo in a few words.");
    const [saved] = await rest(`gallery_photos?id=eq.${p.id}`, { method: "PATCH", body: { alt }, prefer: "return=representation" });
    if (!saved) throw new Error("Nothing was saved. Sign in again and retry.");
    p.alt = input.defaultValue = input.value = saved.alt;
    say("Description saved.");
  }

  async function swap(a, b) {
    const [x, y] = [photos[a], photos[b]];
    await Promise.all(photos.map((p, i) => (p.sort === i ? null : rest(`gallery_photos?id=eq.${p.id}`, { method: "PATCH", body: { sort: i } }))));
    await rest(`gallery_photos?id=eq.${x.id}`, { method: "PATCH", body: { sort: b } });
    await rest(`gallery_photos?id=eq.${y.id}`, { method: "PATCH", body: { sort: a } });
    await loadGallery();
  }

  async function removePhoto(p) {
    if (!confirm("Remove this photo from the gallery?")) return;
    const gone = await rest(`gallery_photos?id=eq.${p.id}`, { method: "DELETE", prefer: "return=representation" });
    if (!gone.length) throw new Error("Nothing was removed. Sign in again and retry.");
    // Only uploads are deleted; the site's own images stay in the site's files.
    for (const path of [p.bw_path, p.colour_path]) if (path?.startsWith("gallery/")) deletePicture(path);
    await loadGallery();
    say("Removed.");
  }

  /** Width and height after the upload shrinks the longest side to `max`, so the page can save space for it. */
  async function size(file, max) {
    try {
      const bmp = await createImageBitmap(file);
      const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
      return { width: Math.round(bmp.width * scale), height: Math.round(bmp.height * scale) };
    } catch { return { width: null, height: null }; }
  }

  async function addPhoto() {
    clearFlags(galleryForm);
    if (photos.length >= MAX_PHOTOS) throw new Error(`The gallery holds ${MAX_PHOTOS} photos. Remove one to add another.`);
    const f = galleryForm.elements;
    const colour = f.colour.files[0], bw = f.bw.files[0];
    if (!colour && !bw) flag(f.colour, "Choose the colour photo, the black-and-white one, or both.");
    const alt = oneLine(f.alt.value);
    if (!alt) flag(f.alt, "Describe the photo in a few words.");
    const state = $("[data-state]", galleryForm);
    const made = [];
    try {
      state.textContent = "Uploading…";
      const colour_path = colour ? (made.push(await uploadPicture("gallery", colour, 1440)), made.at(-1)) : null;
      const bw_path = bw ? (made.push(await uploadPicture("gallery", bw, 1440)), made.at(-1)) : null;
      const sort = photos.reduce((m, p) => Math.max(m, p.sort), -1) + 1;
      const [saved] = await rest("gallery_photos", {
        method: "POST", body: { colour_path, bw_path, alt, sort, ...(await size(colour || bw, 1440)) }, prefer: "return=representation",
      });
      if (!saved) throw new Error("Nothing was saved. Sign in again and retry.");
    } catch (err) {
      // Unsure whether the row was saved: keep the files, or a saved photo would lose its pictures.
      if (!err.unsure) made.forEach(deletePicture);
      state.textContent = "";
      throw err;
    }
    galleryForm.reset();
    $("#gallery-files").textContent = "Added at the end of the gallery. Move it up to show it sooner.";
    state.textContent = "";
    await loadGallery();
  }
  galleryForm.addEventListener("submit", (e) => { e.preventDefault(); busy($("[type=submit]", galleryForm), addPhoto); });
  galleryForm.addEventListener("change", (e) => {
    if (e.target.type !== "file") return;
    const chosen = ["colour", "bw"].map((n) => galleryForm.elements[n].files[0] && `${n === "bw" ? "Black and white" : "Colour"}: ${galleryForm.elements[n].files[0].name}`).filter(Boolean);
    $("#gallery-files").textContent = chosen.join(" · ");
  });

  return { loadAbout, loadGallery, loadLinks };
}

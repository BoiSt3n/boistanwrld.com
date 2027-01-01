// The Stats tab. Reads with the signed-in admin's token; row-level security is the access control.
// Everything from the database or a file is written with textContent, never as HTML.
import { AGES, GENDERS, advise, readExport, readPlaces, summarise } from "./stats-data.js";

const $ = (sel) => document.querySelector(sel);
const SVG = "http://www.w3.org/2000/svg";

export function initStats({ rest, all, el, say, busy, today }) {
  let data = null, days = 30, metric = "streams";

  const svg = (tag, attrs, ...children) => {
    const node = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    node.append(...children);
    return node;
  };
  const num = (n) => n.toLocaleString("en-GB");
  const dayLabel = (label) => new Date(`${label.length === 7 ? `${label}-15` : label}T12:00:00Z`)
    .toLocaleDateString("en-GB", label.length === 7 ? { month: "short", year: "2-digit" } : { day: "numeric", month: "short" });
  const countryName = (code) => {
    try { return new Intl.DisplayNames(["en"], { type: "region" }).of(code); } catch { return code; }
  };

  const note = (text) => el("p", { className: "count", textContent: text });
  const section = (title, sub, ...children) =>
    el("section", { className: "stat-block" }, el("h2", { className: "sub", textContent: title }), ...(sub ? [note(sub)] : []), ...children);

  function bars(items, empty, unit = "") {
    if (!items.some((i) => i.n)) return note(empty);
    const max = Math.max(...items.map((i) => i.n));
    return el("ul", { className: "bars" }, ...items.map((i) => {
      const fill = el("i");
      fill.style.width = `${(i.n / max) * 100}%`;
      fill.hidden = !i.n;
      return el("li", {},
        el("span", { textContent: i.name }),
        el("b", { textContent: `${num(i.n)}${unit}` }),
        el("span", { className: "track" }, fill));
    }));
  }

  function line(series) {
    const values = series.map((p) => p[metric]);
    if (!values.some(Boolean)) return note(`No ${metric} in this period.`);
    const W = 340, H = 150, L = 4, R = 4, T = 18, B = 22;
    const max = Math.max(...values);
    const x = (i) => L + (series.length === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (series.length - 1));
    const y = (v) => T + (1 - v / max) * (H - T - B);
    const points = values.map((v, i) => `${x(i)},${y(v)}`).join(" ");
    const dot = svg("circle", { r: 4, class: "dot", cx: -10, cy: -10 });
    const readout = el("p", { className: "readout" });
    const show = (i) => {
      dot.setAttribute("cx", x(i)); dot.setAttribute("cy", y(values[i]));
      readout.textContent = `${dayLabel(series[i].label)}: ${num(values[i])} ${metric}`;
    };
    const chart = svg("svg", { viewBox: `0 0 ${W} ${H}`, class: "line-chart", role: "img", "aria-label": `${metric} over time, highest ${max}` },
      svg("line", { x1: L, x2: W - R, y1: y(0), y2: y(0), class: "axis" }),
      svg("line", { x1: L, x2: W - R, y1: y(max), y2: y(max), class: "grid" }),
      svg("text", { x: L, y: y(max) - 5 }, num(max)),
      svg("text", { x: L, y: H - 5 }, dayLabel(series[0].label)),
      svg("text", { x: W - R, y: H - 5, "text-anchor": "end" }, dayLabel(series.at(-1).label)),
      svg("polyline", { points, class: "trace" }),
      dot);
    const move = (e) => {
      const box = chart.getBoundingClientRect();
      const at = ((e.clientX - box.left) / box.width) * W;
      show(Math.max(0, Math.min(series.length - 1, Math.round(((at - L) / (W - L - R)) * (series.length - 1)))));
    };
    chart.addEventListener("pointermove", move);
    chart.addEventListener("pointerdown", move);
    show(values.indexOf(max));
    return el("div", {}, chart, readout);
  }

  function donut(shares) {
    const items = GENDERS.map((name) => ({ name, n: shares?.[name] ?? 0 })).filter((g) => g.n);
    if (!items.length) return note("Type in the gender figures below to see them here.");
    const total = items.reduce((t, g) => t + g.n, 0);
    const colors = ["#d4af37", "#f5f5f5", "#7d7d7d", "#4a4a4a"];
    let offset = 25;
    const ring = svg("svg", { viewBox: "0 0 42 42", class: "donut", "aria-hidden": "true" }, ...items.map((g) => {
      const share = (g.n / total) * 100;
      const arc = svg("circle", { cx: 21, cy: 21, r: 15.915, fill: "none", stroke: colors[GENDERS.indexOf(g.name)], "stroke-width": 6,
        "stroke-dasharray": `${Math.max(share - 0.8, 0.2)} ${100 - Math.max(share - 0.8, 0.2)}`, "stroke-dashoffset": offset });
      offset -= share;
      return arc;
    }));
    return el("div", { className: "donut-row" }, ring, el("ul", { className: "legend" }, ...items.map((g) => {
      const key = el("i");
      key.style.background = colors[GENDERS.indexOf(g.name)];
      return el("li", {}, key, `${g.name} ${g.n}%`);
    })));
  }

  const kpi = (label, value, change) =>
    el("div", { className: "kpi" },
      el("small", { textContent: label }),
      el("strong", { textContent: value }),
      el("small", { className: change > 0 ? "up" : "", textContent: change === null || change === undefined ? "" : `${change > 0 ? "+" : ""}${num(change)} vs before` }));

  function toggle(choices, current, pick, label) {
    return el("div", { className: "choices", role: "group", ariaLabel: label }, ...choices.map(([value, text]) => {
      const b = el("button", { type: "button", textContent: text });
      b.setAttribute("aria-pressed", String(value === current));
      b.addEventListener("click", () => {
        const scroll = scrollY;
        pick(value);
        render();
        scrollTo(0, scroll);
        [...$("#stats-body").querySelectorAll("button")].find((x) => x.textContent === text && x.getAttribute("aria-pressed") === "true")?.focus({ preventScroll: true });
      });
      return b;
    }));
  }

  function render() {
    const s = summarise({ ...data, days, today: today() });
    const a = s.audience;
    const topCity = a?.cities?.[0]?.name ?? s.siteCities[0]?.name ?? "—";
    const typed = a ? `Spotify figures you typed in on ${dayLabel(a.takenOn)}, for all songs together.` : null;

    $("#stats-body").replaceChildren(
      toggle([[7, "7 days"], [30, "30 days"], [null, "All time"]], days, (v) => (days = v), "Period"),
      note(s.dataUpTo ? `Spotify numbers go up to ${dayLabel(s.dataUpTo)}.${s.followers === null ? "" : ` ${num(s.followers)} followers.`}` : "No Spotify numbers yet."),
      el("div", { className: "kpis" },
        kpi("Site visits", num(s.visits.n), s.visits.change),
        kpi("Spotify streams", num(s.streams.n), s.streams.change),
        kpi("New signups", num(s.signups.n), s.signups.change),
        kpi("Top city", topCity)),
      section("Over time", null,
        toggle([["streams", "Streams"], ["visits", "Site visits"]], metric, (v) => (metric = v), "Chart shows"),
        line(s.series)),
      section("Streams by platform", `All time${s.appleUpTo ? `. Apple Music up to ${dayLabel(s.appleUpTo)}` : ""}.`,
        bars(s.platforms, "Upload your files below to compare.")),
      section("Songs", "Spotify streams in this period.",
        bars(s.songs.map((x) => ({ name: x.name, n: x.period })), "No song streams in this period.")),
      section("Sounds taking off", "Streams in this period, by the sound tags on each song.",
        bars(s.sounds, "Add sound tags to your songs below.")),
      section("Links tapped on your site", null, bars(s.links, "No link taps in this period.")),
      section("Listeners by city", typed, bars(a?.cities ?? [], "Type in your top cities below.")),
      section("Listeners by country", typed, bars(a?.countries ?? [], "Type in your top countries below.")),
      section("Who is listening", typed,
        donut(a?.gender),
        bars(AGES.map((name) => ({ name, n: a?.age?.[name] ?? 0 })), "Type in the age figures below to see them here.", "%")),
      section("Where your site visitors are", "Visits to boistanwrld.com in this period.",
        bars(s.siteCities.slice(0, 8), "No cities recorded yet."),
        bars(s.siteCountries.slice(0, 5).map((c) => ({ name: countryName(c.name), n: c.n })), "No countries recorded yet.")),
      section("What to do next", null, el("ul", { className: "advice" }, ...advise(s, today()).map((t) => el("li", { textContent: t })))));
  }

  async function load() {
    try {
      await read();
    } catch (err) {
      if (/stats_|\.city|column .*city/.test(err.message)) throw new Error("The database isn't ready for Stats yet. The file 0009_stats.sql needs to be applied first.");
      throw err;
    }
  }

  async function read() {
    const [daily, snapshots, events, subscribers, releases, tags] = await Promise.all([
      all("stats_daily?select=*&order=day.asc,song.asc,source.asc"),
      rest("stats_snapshots?select=*&order=taken_on.desc&limit=200"),
      all("site_events?select=type,country,city,meta,created_at&type=in.(PAGE_VIEW,STREAM_CLICK,SOCIAL_CLICK)&order=id.asc"),
      all("subscribers?select=status,created_at,confirmed_at&order=id.asc"),
      rest("releases?select=title"),
      rest("stats_songs?select=key,tags"),
    ]);
    data = { daily, snapshots, events, subscribers, releases, tags };
    fillForm();
    fillTags();
    render();
  }

  /* ---------- Uploading the exports ---------- */
  async function upload(files) {
    // Read every file first, so one wrong file means nothing is half saved.
    const read = [];
    for (const file of files) {
      if (file.size > 2_000_000) throw new Error(`${file.name} is too big to be one of the exports.`);
      read.push(readExport(file.name, await file.text(), today()));
    }
    const saved = [];
    for (const item of read) {
      if (item.kind === "apple") {
        await rest("stats_snapshots?on_conflict=kind,taken_on", {
          method: "POST", prefer: "resolution=merge-duplicates,return=minimal",
          body: { kind: "apple", taken_on: item.takenOn, data: item.data },
        });
        saved.push("Apple Music songs");
      } else {
        for (let i = 0; i < item.rows.length; i += 500) {
          await rest("stats_daily?on_conflict=source,song,day", {
            method: "POST", prefer: "resolution=merge-duplicates,return=minimal", body: item.rows.slice(i, i + 500),
          });
        }
        saved.push(item.song || "Spotify timeline");
      }
    }
    await load();
    say(`Saved: ${saved.join(", ")}.`);
  }

  /* ---------- Typing in the audience figures ---------- */
  const form = $("#audience-form");
  const shareInputs = (box, names, prefix) => box.replaceChildren(...names.map((name, i) =>
    el("label", {}, `${name} %`, el("input", { name: `${prefix}${i}`, type: "number", min: "0", max: "100", step: "any", inputMode: "decimal" }))));
  shareInputs($("#gender-inputs"), GENDERS, "g");
  shareInputs($("#age-inputs"), AGES, "a");

  // Figures and tags being typed are never replaced by a reload; saving them clears the mark.
  let audienceTyped = false, tagsTyped = false;
  form.addEventListener("input", () => { audienceTyped = true; });
  $("#tags-form").addEventListener("input", () => { tagsTyped = true; });

  function fillForm() {
    if (audienceTyped) return;
    const last = data.snapshots.find((s) => s.kind === "audience")?.data;
    form.reset();
    if (!last) return;
    GENDERS.forEach((n, i) => (form.elements[`g${i}`].value = last.gender?.[n] ?? ""));
    AGES.forEach((n, i) => (form.elements[`a${i}`].value = last.age?.[n] ?? ""));
    for (const k of ["countries", "cities"]) form.elements[k].value = (last[k] ?? []).map((p) => `${p.name} ${p.n}`).join("\n");
  }

  async function saveAudience() {
    const shares = (names, prefix) => Object.fromEntries(names.flatMap((name, i) => {
      const raw = form.elements[`${prefix}${i}`].value;
      if (raw === "") return [];
      const n = Number(raw);
      if (!(n >= 0 && n <= 100)) throw new Error(`${name} must be between 0 and 100.`);
      return [[name, n]];
    }));
    const figures = {
      gender: shares(GENDERS, "g"), age: shares(AGES, "a"),
      countries: readPlaces(form.elements.countries.value), cities: readPlaces(form.elements.cities.value),
    };
    if (!Object.keys(figures.gender).length && !Object.keys(figures.age).length && !figures.countries.length && !figures.cities.length) {
      throw new Error("Fill in at least one figure first.");
    }
    await rest("stats_snapshots?on_conflict=kind,taken_on", {
      method: "POST", prefer: "resolution=merge-duplicates,return=minimal",
      body: { kind: "audience", taken_on: today(), data: figures },
    });
    audienceTyped = false;
    await load();
    say("Audience figures saved.");
  }

  /* ---------- Sound tags ---------- */
  function fillTags() {
    if (tagsTyped) return;
    const songs = summarise({ ...data, days: null, today: today() }).songs;
    $("#tag-inputs").replaceChildren(...(songs.length
      ? songs.map((s) => {
          const input = el("input", { name: s.key, maxLength: 200, value: s.tags.join(", "), placeholder: "Afro Soul, Healing" });
          return el("label", {}, s.name, input);
        })
      : [note("Upload your files first. Your songs show up here.")]));
  }

  async function saveTags() {
    const rows = [...$("#tag-inputs").querySelectorAll("input")].map((input) => ({
      key: input.name, tags: input.value.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 8),
    }));
    if (!rows.length) throw new Error("Upload your files first.");
    await rest("stats_songs?on_conflict=key", { method: "POST", prefer: "resolution=merge-duplicates,return=minimal", body: rows });
    tagsTyped = false;
    await load();
    say("Sound tags saved.");
  }
  $("#tags-form").addEventListener("submit", (e) => { e.preventDefault(); busy(e.target.querySelector("[type=submit]"), saveTags); });

  $("#stats-files").addEventListener("change", (e) => {
    const input = e.target, files = [...input.files];
    if (files.length) busy(input, () => upload(files)).finally(() => (input.value = ""));
  });
  form.addEventListener("submit", (e) => { e.preventDefault(); busy(form.querySelector("[type=submit]"), saveAudience); });

  return () => busy(null, load);
}

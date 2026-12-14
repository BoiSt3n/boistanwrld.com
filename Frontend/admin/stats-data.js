// Reading the exports and adding up the numbers for the Stats tab. No page code in here,
// so it can be tested with node.

export const nameKey = (s) => String(s || "").toLowerCase().replace(/&/g, "and").replace(/[^\p{L}\p{N}]+/gu, "");

export function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (src[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((v) => v.trim()));
}

const whole = (v) => {
  const n = Number(String(v ?? "").replace(/,/g, "").trim() || NaN);
  return Number.isInteger(n) && n >= 0 ? n : null;
};

const UNREADABLE = "isn't a Spotify timeline or an Apple Music songs file.";

/**
 * Turns one export into what gets saved.
 * { kind: "spotify", song, rows }  song is "" for the audience timeline
 * { kind: "apple", takenOn, data: { songs } }
 */
export function readExport(fileName, text, today) {
  const [head, ...body] = parseCsv(text);
  const cols = (head || []).map((h) => h.trim().toLowerCase());
  const at = (name) => cols.indexOf(name);
  const fail = () => { throw new Error(`${fileName} ${UNREADABLE}`); };

  if (at("date") === 0 && at("streams") > 0) {
    const whose = fileName.replace(/\.csv$/i, "").replace(/\s*\(\d+\)$/, "").replace(/_/g, " ").match(/^(.*?)-(?:audience-)?timeline$/i);
    const audience = at("listeners") > 0;
    if (!audience && !whose) throw new Error(`${fileName}: keep Spotify's file name (Song name-timeline.csv) so the song is known.`);
    const rows = body.map((r) => {
      const day = r[0]?.trim(), streams = whole(r[at("streams")]);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || streams === null) fail();
      return {
        source: "spotify", song: audience ? "" : whose[1].trim().slice(0, 120), day, streams,
        listeners: audience ? whole(r[at("listeners")]) : null,
        saves: audience ? whole(r[at("saves")]) : null,
        followers: audience ? whole(r[at("followers")]) : null,
      };
    });
    // Spotify pads the file with empty days from before the first release.
    const first = rows.findIndex((r) => r.streams || r.listeners || r.saves || r.followers);
    if (first < 0) throw new Error(`${fileName} has no streams in it.`);
    return { kind: "spotify", song: rows[0].song, rows: rows.slice(first) };
  }

  if (at("song") === 0 && at("plays") > 0) {
    const range = fileName.match(/(\d{4}-\d{2}-\d{2})_(\d{4}-\d{2}-\d{2})/);
    const songs = body.slice(0, 100).map((r) => ({
      song: r[0].trim().slice(0, 120),
      plays: whole(r[at("plays")]) ?? fail(),
      shazams: whole(r[at("shazam count")]) ?? 0,
    }));
    if (!songs.length) throw new Error(`${fileName} has no songs in it.`);
    return { kind: "apple", takenOn: range?.[2] ?? today, data: { songs } };
  }
  return fail();
}

/** "Port Harcourt 13" on each line, as [{ name, n }], biggest first. */
export function readPlaces(text) {
  return String(text || "").split(/\n|;/).map((l) => l.trim()).filter(Boolean).map((line) => {
    const m = line.match(/^(.*?\p{L}.*?)[\s:,–-]+(\d[\d,]*)$/u);
    const n = m && whole(m[2]);
    if (!m || n === null) throw new Error(`Write "${line}" as a name then a number, like: Lagos 9`);
    return { name: m[1].trim().slice(0, 60), n };
  }).sort((a, b) => b.n - a.n).slice(0, 15);
}

export const AGES = ["Under 18", "18-24", "25-34", "35-44", "45-54", "55-64", "65+"];
export const GENDERS = ["Female", "Male", "Non-binary", "Not specified"];

const addDays = (day, n) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
/** The Lagos calendar day of a timestamp. */
export const lagosDay = (iso) => new Date(Date.parse(iso) + 3600_000).toISOString().slice(0, 10);

const sum = (list, f) => list.reduce((t, x) => t + f(x), 0);
const tally = (list, keyOf) => {
  const counts = new Map();
  for (const x of list) {
    const name = keyOf(x);
    if (name) counts.set(name, (counts.get(name) || 0) + 1);
  }
  return [...counts].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n);
};

const PLATFORMS = { spotify: "Spotify", "apple-music": "Apple Music", youtube: "YouTube", instagram: "Instagram", tiktok: "TikTok", x: "X", linktree: "Linktree" };

/**
 * Everything the screen shows for one period.
 * days: 7, 30, or null for all time. A period ends today and includes it.
 */
export function summarise({ daily, snapshots, events, subscribers, releases, tags, days, today }) {
  const from = days ? addDays(today, 1 - days) : "0000-00-00";
  const before = days ? addDays(from, -days) : null;
  const inNow = (day) => day >= from && day <= today;
  const inBefore = (day) => Boolean(before) && day >= before && day < from;
  const change = (count) => (days ? count(inNow) - count(inBefore) : null);

  const overall = daily.filter((r) => r.song === "").sort((a, b) => a.day.localeCompare(b.day));
  const streams = (match) => sum(overall.filter((r) => match(r.day)), (r) => r.streams);
  const stamped = events.map((e) => ({ ...e, day: lagosDay(e.created_at) }));
  const visits = (match) => stamped.filter((e) => e.type === "PAGE_VIEW" && match(e.day)).length;
  const signups = (match) => subscribers.filter((s) => s.status === "confirmed" && match(lagosDay(s.confirmed_at || s.created_at))).length;

  const now = stamped.filter((e) => inNow(e.day));
  const latest = (kind) => snapshots.filter((s) => s.kind === kind).sort((a, b) => b.taken_on.localeCompare(a.taken_on))[0] ?? null;
  const audience = latest("audience");
  const apple = latest("apple");

  // Per song: all-time and period streams from Spotify, plus Apple plays.
  const songs = new Map();
  const songOf = (name) => {
    const key = nameKey(name);
    if (!songs.has(key)) {
      const release = releases.find((r) => nameKey(r.title) === key);
      songs.set(key, { key, name: release?.title ?? name, tags: tags.find((t) => t.key === key)?.tags ?? [], spotify: 0, period: 0, apple: 0 });
    }
    return songs.get(key);
  };
  for (const r of daily) {
    if (!r.song) continue;
    const s = songOf(r.song);
    s.spotify += r.streams;
    if (inNow(r.day)) s.period += r.streams;
  }
  for (const a of apple?.data.songs ?? []) songOf(a.song).apple += a.plays;
  const songList = [...songs.values()].sort((a, b) => b.period - a.period || b.spotify - a.spotify);

  const sounds = new Map();
  for (const s of songList) for (const tag of s.tags) {
    const entry = sounds.get(nameKey(tag)) || { name: tag, n: 0, songs: 0 };
    entry.n += s.period;
    entry.songs += 1;
    sounds.set(nameKey(tag), entry);
  }

  // The line: one point per day, or per month for all time.
  const series = [];
  if (days) {
    for (let day = from; day <= today; day = addDays(day, 1)) {
      series.push({ label: day, streams: streams((d) => d === day), visits: visits((d) => d === day) });
    }
  } else {
    const months = [...new Set([...overall.map((r) => r.day.slice(0, 7)), ...stamped.map((e) => e.day.slice(0, 7))])].sort();
    for (const m of months) {
      series.push({ label: m, streams: streams((d) => d.startsWith(m)), visits: visits((d) => d.startsWith(m)) });
    }
  }

  const clicks = now.filter((e) => e.type === "STREAM_CLICK" || e.type === "SOCIAL_CLICK");
  return {
    from: days ? from : null,
    dataUpTo: overall.at(-1)?.day ?? null,
    visits: { n: visits(inNow), change: change(visits) },
    streams: { n: streams(inNow), change: change(streams) },
    signups: { n: signups(inNow), change: change(signups) },
    platforms: [
      { name: "Spotify", n: sum(overall, (r) => r.streams) },
      { name: "Apple Music", n: sum(apple?.data.songs ?? [], (s) => s.plays) },
    ].filter((p) => p.n).sort((a, b) => b.n - a.n),
    appleUpTo: apple?.taken_on ?? null,
    series,
    links: tally(clicks, (e) => PLATFORMS[e.meta?.platform] ?? e.meta?.platform),
    siteCities: tally(now.filter((e) => e.type === "PAGE_VIEW"), (e) => e.city),
    siteCountries: tally(now.filter((e) => e.type === "PAGE_VIEW"), (e) => e.country),
    audience: audience && { takenOn: audience.taken_on, ...audience.data },
    songs: songList,
    sounds: [...sounds.values()].sort((a, b) => b.n - a.n),
    followers: overall.findLast((r) => r.followers !== null)?.followers ?? null,
    overall,
  };
}

const biggest = (obj) => Object.entries(obj ?? {}).sort((a, b) => b[1] - a[1])[0];

/** Plain suggestions, each tied to a number the admin can see on the same screen. */
export function advise(s, today) {
  const out = [];
  if (!s.dataUpTo) out.push("Upload your Spotify audience timeline to see streams here.");
  else if (s.dataUpTo < addDays(today, -35)) out.push("Your Spotify numbers are over a month old. Upload a new export.");

  const total = sum(s.songs, (x) => x.spotify);
  const top = [...s.songs].sort((a, b) => b.spotify - a.spotify)[0];
  if (top && total && s.songs.length > 1) {
    out.push(`${top.name} brings ${Math.round((top.spotify / total) * 100)}% of your song streams. Lead with it when someone is new to you.`);
  }
  const best = [...s.overall].sort((a, b) => b.streams - a.streams)[0];
  if (best?.streams) out.push(`Your biggest day was ${new Date(`${best.day}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })} with ${best.streams} streams. Look at what you posted or released around then and do it again.`);

  const city = s.audience?.cities?.[0];
  if (city) out.push(`${city.name} is your strongest city with ${city.n} listeners. Try a post or a small show aimed at ${city.name} first.`);
  const next = s.audience?.cities?.[1];
  if (next) out.push(`${next.name} comes next (${next.n}). Name it in a post and invite people there to sign up for shows.`);

  const age = biggest(s.audience?.age), gender = biggest(s.audience?.gender);
  if (age?.[1] && gender?.[1]) out.push(`Most listeners are aged ${age[0]} (${age[1]}%) and ${gender[1]}% are ${gender[0].toLowerCase()}. Speak to them in your captions and visuals.`);
  if (s.songs.length && !s.sounds.length) out.push("Add sound tags to your songs below to see which sound is taking off.");
  return out;
}

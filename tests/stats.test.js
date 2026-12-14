import { test } from "node:test";
import assert from "node:assert/strict";
import { advise, lagosDay, readExport, readPlaces, summarise } from "../Frontend/admin/stats-data.js";
import * as event from "../api/analytics/event.js";
import * as reminder from "../api/stats-reminder.js";

const TIMELINE = "date,listeners,monthly listeners,monthly active listeners,super listeners,streams,playlist adds,saves,followers\n2024-01-01,0,0,0,0,0,0,0,0\n2026-12-12,3,35,30,1,7,0,2,88\n2026-12-13,1,35,30,1,0,0,0,88\n";

test("export: the audience timeline drops empty early days", () => {
  const out = readExport("BOI_STN-audience-timeline.csv", TIMELINE, "2026-12-15");
  assert.equal(out.song, "");
  assert.equal(out.rows.length, 2);
  assert.deepEqual(out.rows[0], { source: "spotify", song: "", day: "2026-12-12", streams: 7, listeners: 3, saves: 2, followers: 88 });
});

test("export: a song timeline takes its name from the file, also a second download", () => {
  const csv = "date,streams\r\n2026-05-28,1\r\n";
  assert.equal(readExport("Dirty_Piano-timeline.csv", csv, "x").song, "Dirty Piano");
  assert.equal(readExport("My Pay-timeline (1).csv", csv, "x").song, "My Pay");
  assert.throws(() => readExport("download.csv", csv, "x"), /keep Spotify's file name/);
});

test("export: Apple Music songs, dated by the end of the range in the name", () => {
  const out = readExport("songs_1_2015-06-30_2026-12-13.csv", 'Song,Plays,Avg. Daily Listeners,Shazam Count,Radio Spins,Purchases\n"Pay, Me","1,201",1,11,0,0\n', "2026-12-15");
  assert.equal(out.takenOn, "2026-12-13");
  assert.deepEqual(out.data.songs, [{ song: "Pay, Me", plays: 1201, shazams: 11 }]);
});

test("export: anything else is refused", () => {
  assert.throws(() => readExport("x.csv", "email,status\na@b.co,ok\n", "x"), /isn't a Spotify timeline/);
  assert.throws(() => readExport("A-timeline.csv", "date,streams\n2026-01-01,abc\n", "x"), /isn't a Spotify timeline/);
});

test("places: name then number, sorted; a bad line is named", () => {
  assert.deepEqual(readPlaces("Lagos 9\nPort Harcourt: 13\n"), [{ name: "Port Harcourt", n: 13 }, { name: "Lagos", n: 9 }]);
  assert.throws(() => readPlaces("Lagos"), /"Lagos"/);
});

test("days are counted on the Lagos clock", () => {
  assert.equal(lagosDay("2026-12-14T23:30:00Z"), "2026-12-15");
});

test("summary: a week against the week before, songs matched to their sound tags", () => {
  const day = (song, d, streams) => ({ source: "spotify", song, day: d, streams, followers: null });
  const s = summarise({
    daily: [day("", "2026-12-12", 7), day("", "2026-12-05", 2), day("Duty and Desire", "2026-12-12", 7)],
    snapshots: [],
    events: [{ type: "PAGE_VIEW", city: "Lagos", created_at: "2026-12-14T10:00:00Z" }, { type: "STREAM_CLICK", meta: { platform: "apple-music" }, created_at: "2026-12-14T10:00:00Z" }],
    subscribers: [{ status: "pending", created_at: "2026-12-14T10:00:00Z" }],
    releases: [{ title: "Duty & Desire" }],
    tags: [{ key: "dutyanddesire", tags: ["Afro Soul"] }],
    days: 7, today: "2026-12-15",
  });
  assert.deepEqual(s.streams, { n: 7, change: 5 });
  assert.deepEqual(s.visits, { n: 1, change: 1 });
  assert.equal(s.signups.n, 0);
  assert.equal(s.songs[0].name, "Duty & Desire");
  assert.deepEqual(s.sounds, [{ name: "Afro Soul", n: 7, songs: 1 }]);
  assert.deepEqual(s.links, [{ name: "Apple Music", n: 1 }]);
  assert.equal(s.series.length, 7);
  assert.ok(advise(s, "2026-12-15").some((t) => t.includes("12 December 2026 with 7 streams")));
});

test("summary: nothing uploaded yet still works", () => {
  const s = summarise({ daily: [], snapshots: [], events: [], subscribers: [], releases: [], tags: [], days: null, today: "2026-12-15" });
  assert.deepEqual(s.series, []);
  assert.match(advise(s, "2026-12-15")[0], /Upload your Spotify/);
});

const env = () => Object.assign(process.env, { SUPABASE_URL: "https://db.test", SUPABASE_SECRET_KEY: "sb_secret_x", RESEND_API_KEY: "re_x", EMAIL_FROM: "a@b.test", SITE_URL: "https://site.test" });

test("visits: keep the city, and still count if the database has no city column yet", async () => {
  env();
  const rows = [];
  let hasColumn = true;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes("rate_hit")) return Response.json(true);
    const body = JSON.parse(init.body);
    if (!hasColumn && body.city) return new Response('column "city" does not exist', { status: 400 });
    rows.push(body);
    return new Response(null, { status: 201 });
  };
  const visit = () => event.POST(new Request("https://site.test/api/analytics/event", {
    method: "POST", headers: { "x-vercel-ip-city": "Port%20Harcourt" }, body: JSON.stringify({ type: "PAGE_VIEW" }),
  }));
  await visit();
  hasColumn = false;
  await visit();
  assert.equal(rows[0].city, "Port Harcourt");
  assert.equal(rows.length, 2);
  assert.ok(!("city" in rows[1]));
});

test("reminder: only the cron secret can send it", async () => {
  env();
  const sent = [];
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.includes("/admins")) return Response.json([{ user_id: "u1" }]);
    if (u.includes("/admin/users/u1")) return Response.json({ email: "stan@x.co" });
    sent.push(JSON.parse(init.body));
    return Response.json({});
  };
  const call = (auth) => reminder.GET(new Request("https://site.test/api/stats-reminder", { headers: auth ? { authorization: auth } : {} }));
  delete process.env.CRON_SECRET;
  assert.equal((await call("Bearer ")).status, 401);
  process.env.CRON_SECRET = "s3cret";
  assert.equal((await call()).status, 401);
  assert.equal((await call("Bearer wrong!")).status, 401);
  assert.equal(sent.length, 0);
  assert.equal((await call("Bearer s3cret")).status, 200);
  assert.deepEqual(sent[0].to, ["stan@x.co"]);
});

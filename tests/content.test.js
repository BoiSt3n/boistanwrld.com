import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import * as content from "../api/content.js";
import * as subscribe from "../api/subscribe.js";
import * as confirm from "../api/confirm.js";

let calls, people, failDb, failSite;
beforeEach(() => {
  Object.assign(process.env, {
    SUPABASE_URL: "https://db.test", SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x", SUPABASE_SECRET_KEY: "sb_secret_x",
    RESEND_API_KEY: "re_x", EMAIL_FROM: "BOI <a@b.test>", SITE_URL: "https://site.test/",
  });
  calls = []; people = new Map(); failDb = false; failSite = false;
  console.error = () => {};
});

globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url);
  const body = init.body ? JSON.parse(init.body) : undefined;
  calls.push({ u, init, body });
  if (failDb) return Response.json({ message: "down" }, { status: 500 });
  if (u.host === "api.resend.com") return Response.json({ id: "x" });
  const path = u.pathname.replace("/rest/v1/", "");
  if (path === "rpc/rate_hit") return Response.json(true);
  if (path === "releases") return Response.json([{ id: "r1", title: "Duty & Desire", cover_path: "releases/dd.webp", spotify_url: null }]);
  if (path === "videos") return Response.json([{ id: "v1", title: "V", youtube_id: "abcdefghijk", thumbnail_path: null }]);
  if (path === "shows") return Response.json([]);
  if (path === "site_about") return failSite ? Response.json({}, { status: 404 }) : Response.json([{ lede: "I write.", pillars: [{ title: "A", line: "B" }] }]);
  if (path === "gallery_photos") return Response.json([
    { bw_path: "/Images/gallery/dsc1978-bw-960.webp", colour_path: "gallery/c.webp", alt: "Seated", width: 960, height: 1440 },
    { bw_path: null, colour_path: "gallery/only.webp", alt: "Close-up", width: null, height: null },
  ]);
  if (path === "social_links") return Response.json([{ label: "Instagram", url: "https://instagram.com/x" }]);
  if (path === "subscribers") {
    const email = u.searchParams.get("email")?.replace("eq.", "");
    const token = u.searchParams.get("token")?.replace("eq.", "");
    const match = [...people.values()].filter((p) => (!email || p.email === email) && (!token || p.token === token));
    if (init.method === "POST") {
      if (!people.has(body.email)) people.set(body.email, { status: "pending", token: randomUUID(), city: null, ...body });
      return new Response(null, { status: 201 });
    }
    if (init.method === "PATCH") match.forEach((p) => Object.assign(p, body));
    return Response.json(match);
  }
  throw new Error(`unexpected ${path}`);
};


test("content: unreleased songs and future videos are filtered on the server, by Lagos date", async () => {
  const res = await content.GET();
  assert.equal(res.status, 200);
  const today = content.lagosToday();
  const releases = calls.find((c) => c.u.pathname.endsWith("/releases")).u.searchParams;
  assert.equal(releases.get("or"), `(release_date.is.null,release_date.lte.${today})`);
  assert.equal(calls.find((c) => c.u.pathname.endsWith("/videos")).u.searchParams.get("published_on"), `lte.${today}`);
  const shows = calls.filter((c) => c.u.pathname.endsWith("/shows")).map((c) => c.u.searchParams.get("show_date"));
  assert.deepEqual(shows.sort(), [`gte.${today}`, `lt.${today}`].sort());
  assert.match(res.headers.get("cache-control"), /s-maxage=60/);
});

test("content: turns stored picture paths into public links and hides the paths", async () => {
  const data = await (await content.GET()).json();
  assert.equal(data.releases[0].cover, "https://db.test/storage/v1/object/public/media/releases/dd.webp");
  assert.equal(data.releases[0].cover_path, undefined);
  assert.equal(data.videos[0].thumbnail, null);
});

test("content: Lagos midnight is when the day changes", () => {
  assert.equal(content.lagosToday(Date.parse("2026-12-31T22:59:00Z")), "2026-12-31");
  assert.equal(content.lagosToday(Date.parse("2026-12-31T23:00:00Z")), "2027-01-01");
});

test("content: a database failure is an error, not an empty page", async () => {
  failDb = true;
  assert.equal((await content.GET()).status, 502);
});

const join = (body) => subscribe.POST(new Request("https://site.test/api/subscribe", {
  method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": "1.2.3.4" },
  body: JSON.stringify({ honeypot: "", ...body }),
}));

test("city request: saved on a new signup only; typing someone's email can't change their city", async () => {
  await join({ email: "a@b.co", city: "  Port   Harcourt  " });
  assert.equal(people.get("a@b.co").city, "Port Harcourt");
  await join({ email: "a@b.co", city: "Abuja" });
  assert.equal(people.get("a@b.co").city, "Port Harcourt");
  people.get("a@b.co").status = "confirmed";
  await join({ email: "a@b.co", city: "Accra" });
  assert.equal(people.get("a@b.co").city, "Port Harcourt");
});

test("confirm page keeps the city they gave, shown safely as text", async () => {
  await join({ email: "x@b.co", city: '"><script>alert(1)</script>' });
  const p = people.get("x@b.co");
  const html = await (await confirm.GET(new Request(`https://site.test/api/confirm?token=${p.token}`))).text();
  assert.ok(!html.includes("<script>alert"));
  assert.ok(html.includes('value="&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;"'));
});

test("confirm page: once confirmed, a forwarded link doesn't show their city, and leaving it empty keeps it", async () => {
  await join({ email: "fwd@b.co", city: "Ibadan" });
  const p = people.get("fwd@b.co");
  let html = await (await confirm.GET(new Request(`https://site.test/api/confirm?token=${p.token}`))).text();
  assert.ok(html.includes('value="Ibadan"'), "shown while still pending");
  p.status = "confirmed";
  html = await (await confirm.GET(new Request(`https://site.test/api/confirm?token=${p.token}`))).text();
  assert.ok(!html.includes("Ibadan"));
  await confirm.POST(new Request(`https://site.test/api/confirm?token=${p.token}`, { method: "POST", body: new URLSearchParams({ wants_music: "on", city: "", country: "" }) }));
  assert.equal(p.city, "Ibadan");
  assert.equal(p.wants_music, true);
  await confirm.POST(new Request(`https://site.test/api/confirm?token=${p.token}`, { method: "POST", body: new URLSearchParams({ city: "Accra" }) }));
  assert.equal(p.city, "Accra");
});

test("content: About, gallery and links come with it; site images stay as site paths, uploads become public links", async () => {
  const data = await (await content.GET()).json();
  assert.deepEqual(data.about, { lede: "I write.", pillars: [{ title: "A", line: "B" }] });
  assert.deepEqual(data.gallery[0], { bw: "/Images/gallery/dsc1978-bw-960.webp", colour: "https://db.test/storage/v1/object/public/media/gallery/c.webp", alt: "Seated", width: 960, height: 1440 });
  assert.equal(data.gallery[1].bw, null);
  assert.deepEqual(data.links, [{ label: "Instagram", url: "https://instagram.com/x" }]);
  const g = calls.find((c) => c.u.pathname.endsWith("/gallery_photos")).u.searchParams;
  assert.equal(g.get("order"), "sort.asc,created_at.asc");
});

test("content: if About, gallery or links can't be read, songs, videos and shows still come through", async () => {
  failSite = true;
  const res = await content.GET();
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.releases.length, 1);
  assert.deepEqual([data.about, data.gallery, data.links], [null, [], []]);
});

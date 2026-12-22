import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as pages from "../api/pages.js";
const letterPage = { GET: (r) => pages.GET(withPage(r, "letters")) };
const musicPage = { GET: (r) => pages.GET(withPage(r, "music")) };
const sitemap = { GET: () => pages.GET(new Request("https://boistanwrld.com/api/pages?page=sitemap")) };
function withPage(r, page) { const u = new URL(r.url); u.searchParams.set("page", page); return new Request(u); }
import * as content from "../api/content.js";
import { slugify, snippet, ldJson, esc } from "../api/_lib/seo.js";

let calls, failDb, letters, releases;
beforeEach(() => {
  Object.assign(process.env, { SUPABASE_URL: "https://db.test", SUPABASE_SECRET_KEY: "sb_secret_x" });
  calls = []; failDb = false; patches = []; noSlugColumn = false;
  console.error = () => {};
  letters = [
    { number: 1, title: null, body: "Some people become memories\nbefore they become strangers.", category: "heartbreak", publish_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-02T00:00:00Z", letter_categories: { name: "Heartbreak" } },
    { number: 2, title: "</script><script>alert(1)</script>", body: "<img src=x onerror=alert(1)> & more", category: "gone", publish_at: "2026-12-03T00:00:00Z", updated_at: null, letter_categories: null },
    { number: 3, title: null, body: "Hope.", category: "hope", publish_at: "2026-12-04T00:00:00Z", updated_at: "2026-12-05T00:00:00Z", letter_categories: { name: "Hope" } },
  ];
  releases = [
    { id: "aaaaaaaa-1", title: "STORM", line: "Letter one", description: null, cover_path: null, release_date: "2026-01-01", spotify_url: "https://open.spotify.com/track/s", apple_url: null, ytmusic_url: null, updated_at: "2026-11-01T00:00:00Z" },
    { id: "bbbbbbbb-2", title: "Duty & Desire", line: "Letter four", description: "A letter <b>to</b> the heart.", cover_path: "releases/dd.webp", release_date: "2026-11-20", spotify_url: null, apple_url: "https://music.apple.com/x", ytmusic_url: null, updated_at: "2026-12-01T00:00:00Z" },
    { id: "cccccccc-3", title: "Duty and Desire", line: null, description: null, cover_path: null, release_date: "2026-12-01", spotify_url: null, apple_url: null, ytmusic_url: null, updated_at: null },
  ];
});

const pick = (u, rows) => {
  const p = u.searchParams;
  let out = rows;
  const num = p.get("number");
  if (num?.startsWith("eq.")) out = out.filter((l) => l.number === Number(num.slice(3)));
  if (num?.startsWith("lt.")) out = out.filter((l) => l.number < Number(num.slice(3))).reverse();
  if (num?.startsWith("gt.")) out = out.filter((l) => l.number > Number(num.slice(3)));
  const limit = Number(p.get("limit") || 1e9), offset = Number(p.get("offset") || 0);
  return out.slice(offset, offset + limit);
};

let patches, noSlugColumn;
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url);
  calls.push(u);
  if (failDb) return Response.json({ message: "down" }, { status: 500 });
  const path = u.pathname.replace("/rest/v1/", "");
  if (path === "letters") return Response.json(pick(u, letters));
  if (path === "letter_categories") return Response.json([{ slug: "heartbreak", name: "Heartbreak", position: 1 }, { slug: "hope", name: "Hope", position: 4 }]);
  if (path === "releases" && init.method === "PATCH") {
    const patch = { id: u.searchParams.get("id"), only: u.searchParams.get("slug"), ...JSON.parse(init.body) };
    patches.push(patch);
    const row = releases.find((r) => `eq.${r.id}` === patch.id && !r.slug);
    if (row) row.slug = patch.slug; // like the database: only an empty slug is filled
    return new Response(null, { status: 204 });
  }
  if (path === "releases") {
    if (noSlugColumn && u.searchParams.get("select").includes("slug")) {
      return Response.json({ message: "column releases.slug does not exist" }, { status: 400 });
    }
    return Response.json(structuredClone(releases)); // oldest first, as asked
  }
  if (path === "videos" || path === "shows") return Response.json([]);
  if (path === "site_about" || path === "gallery_photos" || path === "social_links") return Response.json([]);
  throw new Error(`unexpected ${path}`);
};

const get = (fn, query = "") => fn.GET(new Request(`https://boistanwrld.com/api/x${query}`));

test("slugify: readable, stable links", () => {
  assert.equal(slugify("Duty & Desire"), "duty-and-desire");
  assert.equal(slugify("Ìfẹ́ (Love)"), "ife-love");
  assert.equal(slugify("!!!", "abcdef1234"), "abcdef12");
  assert.equal(slugify("x".repeat(200)).length, 80);
});

test("snippet cuts at a word and ldJson can't close its script tag", () => {
  assert.equal(snippet("one two three four", 12), "one two…");
  assert.equal(snippet("short", 50), "short");
  assert.ok(!ldJson({ a: "</script><b>" }).includes("</script>"));
  assert.equal(esc(`<"'&>`), "&lt;&quot;&#39;&amp;&gt;");
});

test("letter page: own title, canonical, text, neighbours, and only published letters are asked for", async () => {
  const res = await get(letterPage, "?n=1");
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /<link rel="canonical" href="https:\/\/boistanwrld.com\/letters\/1">/);
  assert.match(html, /<title>“Some people become memories before they become strangers\.” \| Letter No\. 1 \| BOI ST#N<\/title>/);
  assert.match(html, /memories<br>before they become strangers\./);
  assert.match(html, /href="\/letters\/2"/);
  assert.match(html, /href="\/#letter-1"/);
  assert.match(html, /"@type":"CreativeWork"/);
  assert.match(res.headers.get("cache-control"), /s-maxage=300/);
  for (const u of calls.filter((c) => c.pathname.endsWith("/letters"))) {
    assert.equal(u.searchParams.get("status"), "in.(published,scheduled)");
    assert.match(u.searchParams.get("publish_at"), /^lte\./);
  }
});

test("letter page: text from the database can never become markup", async () => {
  const html = await (await get(letterPage, "?n=2")).text();
  assert.ok(!html.includes("<script>alert"));
  assert.ok(!html.includes("<img src=x"));
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt; &amp; more/);
  assert.equal((html.match(/<\/script>/g) || []).length, 4); // only the two structured-data blocks and the Sentry and Vercel Web Analytics tags close
  assert.ok(html.includes('<script defer src="/_vercel/insights/script.js"></script>'));
});

test("letter page: unknown or odd numbers are 404 and noindex; database trouble is 503", async () => {
  for (const q of ["?n=99", "?n=abc", "?n=01", "?n=-1", "?n=1e3"]) {
    const res = await get(letterPage, q);
    assert.equal(res.status, 404, q);
    assert.equal(res.headers.get("x-robots-tag"), "noindex");
  }
  failDb = true;
  const res = await get(letterPage, "?n=1");
  assert.equal(res.status, 503);
  assert.equal(res.headers.get("cache-control"), "no-store");
});

test("letters index groups by theme and keeps letters whose theme was removed", async () => {
  const html = await (await get(letterPage)).text();
  assert.match(html, /id="heartbreak"/);
  assert.match(html, /id="hope"/);
  assert.match(html, /More letters/);
  assert.match(html, /3 so far/);
  assert.ok(html.indexOf('id="heartbreak"') < html.indexOf('id="hope"'));
});

test("music: songs get unique slugs, oldest keeps the plain one; unreleased songs are filtered by Lagos date", async () => {
  const res = await get(musicPage, "?slug=duty-and-desire");
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /<h1>Duty &amp; Desire<\/h1>/);
  assert.match(html, /A letter &lt;b&gt;to&lt;\/b&gt; the heart\./);
  assert.match(html, /Listen on Apple Music/);
  assert.match(html, /"@type":"MusicRecording"/);
  assert.match(html, /"datePublished":"2026-11-20"/);
  const q = calls.find((c) => c.pathname.endsWith("/releases")).searchParams;
  assert.equal(q.get("or"), `(release_date.is.null,release_date.lte.${content.lagosToday()})`);

  const second = await (await get(musicPage, "?slug=duty-and-desire-cccccc")).text();
  assert.match(second, /<h1>Duty and Desire<\/h1>/);
  assert.equal((await get(musicPage, "?slug=not-a-song")).status, 404);
  assert.equal((await get(musicPage, "?slug=../etc")).status, 404);
});

test("music index lists newest first", async () => {
  const html = await (await get(musicPage)).text();
  assert.ok(html.indexOf("Duty and Desire") < html.indexOf("STORM"));
});

test("content API gives each song the same link as its page", async () => {
  const data = await (await content.GET()).json();
  assert.deepEqual(data.releases.map((r) => r.slug), ["duty-and-desire-cccccc", "duty-and-desire", "storm"]);
  assert.ok(!("updated_at" in data.releases[0]));
});

test("sitemap lists fixed pages, every song and every letter; 503 when the database is down", async () => {
  const res = await sitemap.GET();
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /xml/);
  const xml = await res.text();
  for (const path of ["/", "/music", "/letters", "/book", "/music/storm", "/music/duty-and-desire", "/letters/1", "/letters/3"]) {
    assert.ok(xml.includes(`<loc>https://boistanwrld.com${path}</loc>`), path);
  }
  assert.match(xml, /<loc>https:\/\/boistanwrld.com\/letters<\/loc><lastmod>2026-12-05<\/lastmod>/);
  failDb = true;
  assert.equal((await sitemap.GET()).status, 503);
});

test("pages: an unknown page name is a 404", async () => {
  const res = await pages.GET(new Request("https://boistanwrld.com/api/pages?page=admin"));
  assert.equal(res.status, 404);
});

test("music: a stored slug is kept when the song is renamed; new songs get theirs stored once", async () => {
  releases[0].slug = "storm";
  releases[0].title = "STORM (Remix)";
  const html = await (await get(musicPage, "?slug=storm")).text();
  assert.match(html, /<h1>STORM \(Remix\)<\/h1>/);
  assert.equal((await get(musicPage, "?slug=storm-remix")).status, 404);
  // the two songs without a stored slug were given one, and only where it was still empty
  assert.deepEqual(patches.map((p) => [p.id, p.only, p.slug]).sort(),
    [["eq.bbbbbbbb-2", "is.null", "duty-and-desire"], ["eq.cccccccc-3", "is.null", "duty-and-desire-cccccc"]]);
});

test("music: a new song whose title matches a stored slug gets its own", async () => {
  releases[2].slug = "duty-and-desire"; // the newer song already holds the plain slug
  const data = await (await content.GET()).json();
  const slugs = data.releases.map((r) => r.slug);
  assert.equal(new Set(slugs).size, slugs.length);
  assert.ok(slugs.includes("duty-and-desire-bbbbbb"));
});

test("music: before migration 0015 slugs are worked out as before and nothing is written", async () => {
  noSlugColumn = true;
  const data = await (await content.GET()).json();
  assert.deepEqual(data.releases.map((r) => r.slug), ["duty-and-desire-cccccc", "duty-and-desire", "storm"]);
  assert.equal(patches.length, 0);
});

test("404 pages name no address of their own and are kept briefly at the edge", async () => {
  const res = await get(letterPage, "?n=99999");
  assert.equal(res.status, 404);
  const html = await res.text();
  assert.doesNotMatch(html, /rel="canonical"/);
  assert.doesNotMatch(html, /og:url/);
  assert.equal(res.headers.get("cache-control"), "public, max-age=0, s-maxage=300");
  assert.equal(res.headers.get("x-robots-tag"), "noindex");
  failDb = true;
  const down = await get(letterPage, "?n=1");
  assert.equal(down.status, 503);
  assert.equal(down.headers.get("cache-control"), "no-store");
  assert.doesNotMatch(await down.text(), /rel="canonical"/);
});

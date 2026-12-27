// Shared pieces for the pages search engines read: letter pages, song pages and the sitemap.
// Everything from the database is escaped here before it goes into HTML.
import { db, lagosToday } from "./core.js";

/** Search engines should always see the real domain, even on a preview deployment. */
export const SITE = "https://boistanwrld.com";
export const ARTIST_ID = `${SITE}/#artist`;
/** How fans say and type the name. The "#" is dropped by most search boxes. */
export const NAMES = ["Boy Stan", "Boi Stan", "BOI STN", "BOISTN"];
export const OG_IMAGE = `${SITE}/Images/hero-1920.jpg`;

const ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ENTITIES[c]);

/** JSON that is safe inside <script type="application/ld+json">: "</script>" can't close it early. */
export const ldJson = (data) =>
  JSON.stringify(data).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");

/** "Duty & Desire" -> "duty-and-desire". Accents are dropped; empty titles fall back to the id. */
export function slugify(title, fallback = "") {
  const s = String(title ?? "")
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
    .slice(0, 80).replace(/-+$/, "");
  return s || String(fallback).slice(0, 8);
}

/** One line of a letter for titles and descriptions, cut at a word, never mid-word. */
export function snippet(text, max) {
  const flat = String(text ?? "").replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max * 0.6)).replace(/[\s,;:.—-]+$/, "")}…`;
}

/** Letters fans may see: published, or scheduled and now due. */
export const visibleLetters = (select, extra = "") =>
  `letters?select=${select}&status=in.(published,scheduled)` +
  `&publish_at=lte.${encodeURIComponent(new Date().toISOString())}${extra}`;

const RELEASE_COLUMNS = "id,title,line,description,cover_path,release_date,spotify_url,apple_url,ytmusic_url,updated_at";
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/**
 * Songs fans may see: no date set, or out by today's date in Lagos. Each has a unique slug (its
 * page is /music/slug). A song's slug is worked out from its title the first time it is shown and
 * then kept in the database, so renaming a song in /admin never breaks a link Google already has.
 */
export async function visibleReleases() {
  const range = `&or=(release_date.is.null,release_date.lte.${lagosToday()})&order=release_date.asc.nullsfirst,created_at.asc&limit=500`;
  let rows, stored = true;
  try {
    rows = await db(`releases?select=${RELEASE_COLUMNS},slug${range}`);
  } catch (err) {
    if (!/slug/.test(err.message)) throw err;
    rows = await db(`releases?select=${RELEASE_COLUMNS}${range}`); // before migration 0015
    stored = false;
  }
  const taken = new Set(rows.map((r) => r.slug).filter(Boolean));
  const fresh = [];
  // Oldest first, so an older song keeps its link when a newer one gets the same title.
  for (const r of rows) {
    if (r.slug && SLUG.test(r.slug)) continue;
    let slug = slugify(r.title, r.id);
    if (taken.has(slug)) slug = `${slug}-${String(r.id).slice(0, 6)}`;
    taken.add(slug);
    r.slug = slug;
    fresh.push(r);
  }
  // Keep the new ones. Only fills an empty slug; if two requests race, the database's unique rule
  // keeps one and the other page just works the slug out again next time.
  if (stored && fresh.length) {
    await Promise.all(fresh.map((r) =>
      db(`releases?id=eq.${encodeURIComponent(r.id)}&slug=is.null`, { method: "PATCH", body: { slug: r.slug }, prefer: "return=minimal" })
        .catch((err) => console.error("song slug:", err.message))));
  }
  return rows.reverse(); // newest first for display
}

export const coverUrl = (path, supabaseUrl) =>
  path ? `${supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/public/media/${path}` : null;

/** The artist, as every page's structured data refers to it. */
export const artistRef = { "@type": "MusicGroup", "@id": ARTIST_ID, name: "BOI ST#N", alternateName: NAMES, url: `${SITE}/` };

/**
 * A full HTML page for search engines and people alike. `body` is trusted markup built by the caller
 * with esc(); `jsonld` is a list of structured-data objects.
 */
export function seoPage({ title, description, path, body, jsonld = [], image = OG_IMAGE, imageAlt, ogType = "website", status = 200, cache = true }) {
  // Error pages (path null) name no address of their own: they aren't a page to index or share.
  const url = path ? `${SITE}${path}` : null;
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<script async src="https://js.sentry-cdn.com/9676c977b8cf1f6d41e89f6f378d75ce.min.js" crossorigin="anonymous"></script>
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="theme-color" content="#0B0B0B">
<meta name="color-scheme" content="dark">
${url ? `<link rel="canonical" href="${esc(url)}">` : ""}
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
${url ? `<meta property="og:url" content="${esc(url)}">` : ""}
<meta property="og:type" content="${esc(ogType)}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:image:alt" content="${esc(imageAlt || "BOI ST#N seated side-on in a wooden chair, fist to his chin")}">
<meta property="og:site_name" content="BOI ST#N">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@letterfroboistn">
<link rel="icon" href="/favicons/favicon.ico">
<link rel="apple-touch-icon" sizes="180x180" href="/favicons/apple-touch-icon-180x180.png">
<link rel="preload" href="/fonts/outfit-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/css/page.css">
${jsonld.map((d) => `<script type="application/ld+json">${ldJson(d)}</script>`).join("\n")}
<script defer src="/_vercel/insights/script.js"></script>
</head>
<body>
<header class="page-top"><a class="page-logo" href="/">BOI ST#N</a><nav class="page-nav" aria-label="Site"><a href="/#music">Music</a><a href="/letters">Letters</a><a href="/book">Book</a></nav></header>
<main class="page">
${body}
</main>
<footer class="page-foot">
<p>BOI ST#N, said “Boy Stan”. Afrobeats and Afro Soul, where every song is a letter.</p>
<p><a href="/">Home</a> · <a href="/music">Music</a> · <a href="/letters">Letters</a> · <a href="/book">Book</a> · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a></p>
</footer>
</body>
</html>`;
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      // A few minutes at the edge: new letters and songs show up quickly, the database stays quiet.
      "Cache-Control": cache === "short"
        ? "public, max-age=0, s-maxage=300" // a missing page: kept a few minutes so bots can't hammer the database
        : cache ? "public, max-age=0, s-maxage=300, stale-while-revalidate=600" : "no-store",
    },
  });
}

/** Breadcrumb trail for search results: Home > Letters > Letter No. 42 */
export const breadcrumbs = (items) => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: items.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: `${SITE}${path}` })),
});

export function notFound(what) {
  const res = seoPage({
    title: "Not found | BOI ST#N",
    description: "This page isn't here.",
    path: null,
    status: 404,
    cache: "short",
    body: `<section class="lost"><p class="page-kicker">Lost letter</p><h1>This ${esc(what)} isn't here</h1>
<p class="page-meta">It may have moved, or the link is incomplete.</p>
<div class="lost-links"><a href="/">Back to the site</a><a href="/letters">All letters</a></div></section>`,
  });
  res.headers.set("X-Robots-Tag", "noindex");
  return res;
}

/** The database couldn't be reached: say so plainly, and tell search engines to come back later. */
export function unavailable() {
  const res = seoPage({
    title: "Back in a moment | BOI ST#N",
    description: "This page couldn't load just now.",
    path: null,
    status: 503,
    cache: false,
    body: `<section class="lost"><p class="page-kicker">One moment</p><h1>This page couldn't load</h1>
<p class="page-meta">Please try again in a minute.</p>
<div class="lost-links"><a href="/">Back to the site</a></div></section>`,
  });
  res.headers.set("Retry-After", "120");
  res.headers.set("X-Robots-Tag", "noindex");
  return res;
}

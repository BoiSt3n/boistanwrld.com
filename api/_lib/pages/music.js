// /music (every song that's out) and /music/duty-and-desire (one song): pages search engines can list
// as songs by BOI ST#N. vercel.json rewrites both paths here. A song with a future release date has no
// page until its day, the same rule as the homepage.
import { env } from "../core.js";
import { reportError } from "../notify.js";
import {
  SITE, artistRef, breadcrumbs, coverUrl, esc, notFound, seoPage, snippet, unavailable, visibleReleases,
} from "../seo.js";

const ARTIST_SPOTIFY = "https://open.spotify.com/artist/65RvO7oWFGwEVzHTJmcHeg";

const day = (date) =>
  date ? new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "";

const platforms = (r) =>
  [["Spotify", r.spotify_url], ["Apple Music", r.apple_url], ["YouTube Music", r.ytmusic_url]]
    .filter(([, url]) => typeof url === "string" && url.startsWith("https://")); // the database also insists on https

async function one(slug) {
  const releases = await visibleReleases();
  const r = releases.find((x) => x.slug === slug);
  if (!r) return notFound("song");

  const path = `/music/${r.slug}`;
  const cover = coverUrl(r.cover_path, env("SUPABASE_URL"));
  const links = platforms(r);
  const listen = links.length
    ? links.map(([label, url]) => `<a href="${esc(url)}" rel="noopener" target="_blank">Listen on ${esc(label)}</a>`).join("")
    : `<a href="${ARTIST_SPOTIFY}" rel="noopener" target="_blank">Listen on Spotify</a>`;
  const when = day(r.release_date);
  const about = r.description?.trim() || r.line?.trim() || "";

  return seoPage({
    title: `${r.title} by BOI ST#N (Boy Stan)`,
    description: snippet(`${r.title} by BOI ST#N (Boy Stan). ${about || "Afrobeats and Afro Soul."}`, 158),
    path,
    ogType: "music.song",
    image: cover || undefined,
    imageAlt: cover ? `Cover art for ${r.title} by BOI ST#N` : undefined,
    body: `<article class="song-page">
${cover ? `<img class="song-cover" src="${esc(cover)}" width="600" height="600" alt="Cover art for ${esc(r.title)} by BOI ST#N" fetchpriority="high">` : ""}
<p class="page-kicker">${when ? `Out ${esc(when)}` : "Out now"}</p>
<h1>${esc(r.title)}</h1>
${r.line?.trim() ? `<p class="page-meta">${esc(r.line)}</p>` : ""}
${r.description?.trim() ? `<p class="song-desc">${esc(r.description)}</p>` : ""}
<div class="lost-links">${listen}</div>
${releases.length > 1 ? `<h2>More music</h2>
<ul class="letter-list">${releases.filter((x) => x !== r).slice(0, 6).map((x) => `<li><a href="/music/${esc(x.slug)}">${esc(x.title)}</a></li>`).join("")}</ul>` : ""}
</article>`,
    jsonld: [
      {
        "@context": "https://schema.org",
        "@type": "MusicRecording",
        "@id": `${SITE}${path}`,
        url: `${SITE}${path}`,
        name: r.title,
        description: about || undefined,
        byArtist: artistRef,
        datePublished: r.release_date || undefined,
        image: cover || undefined,
        sameAs: links.length ? links.map(([, url]) => url) : undefined,
      },
      breadcrumbs([["BOI ST#N", "/"], ["Music", "/music"], [r.title, path]]),
    ],
  });
}

async function all() {
  const releases = await visibleReleases();
  const supabase = env("SUPABASE_URL");
  const items = releases.map((r) => {
    const cover = coverUrl(r.cover_path, supabase);
    return `<li><a class="song-row" href="/music/${esc(r.slug)}">${cover ? `<img src="${esc(cover)}" width="72" height="72" alt="" loading="lazy">` : `<span class="song-dot" aria-hidden="true"></span>`}<span><strong>${esc(r.title)}</strong>${r.line?.trim() ? `<span class="song-line">${esc(r.line)}</span>` : ""}</span></a></li>`;
  }).join("\n");

  return seoPage({
    title: "Music | BOI ST#N",
    description: snippet(`Songs by BOI ST#N (Boy Stan), Afrobeats and Afro Soul: ${releases.map((r) => r.title).join(", ")}.`, 158),
    path: "/music",
    body: `<p class="page-kicker">BOI ST#N</p>
<h1>Music</h1>
<p class="page-meta">Every song is a letter.</p>
${releases.length ? `<ul class="song-list">${items}</ul>` : `<p>The first letter is on its way.</p>`}
<div class="lost-links"><a href="${ARTIST_SPOTIFY}" rel="noopener" target="_blank">BOI ST#N on Spotify</a><a href="/#music">Back to the site</a></div>`,
    jsonld: [
      {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        "@id": `${SITE}/music`,
        url: `${SITE}/music`,
        name: "Music by BOI ST#N",
        about: artistRef,
        hasPart: releases.map((r) => ({ "@type": "MusicRecording", "@id": `${SITE}/music/${r.slug}`, name: r.title, url: `${SITE}/music/${r.slug}` })),
      },
      breadcrumbs([["BOI ST#N", "/"], ["Music", "/music"]]),
    ],
  });
}

export async function GET(request) {
  const slug = new URL(request.url).searchParams.get("slug");
  try {
    if (slug === null || slug === "") return await all();
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length > 90) return notFound("song");
    return await one(slug);
  } catch (err) {
    console.error("music page:", err.message);
    await reportError("music page", err);
    return unavailable();
  }
}

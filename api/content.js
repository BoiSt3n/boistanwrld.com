// Songs, videos, shows, About, gallery and footer links for the site. Reads with the server key and
// filters here, so a song with a future release date never leaves the server before its day.
import { db, env, json, lagosToday } from "./_lib/core.js";
import { visibleReleases } from "./_lib/seo.js";
import { reportError } from "./_lib/notify.js";
import { guard } from "./_lib/sentry.js";

export { lagosToday };

const picture = (path) =>
  path ? `${env("SUPABASE_URL").replace(/\/+$/, "")}/storage/v1/object/public/media/${path}` : null;
/** Gallery files are uploads (gallery/...) or the site's own images (/Images/...), which stay as they are. */
const galleryFile = (path) => (!path ? null : path.startsWith("/") ? path : picture(path));

/** About, gallery and links. If these can't be read, the page keeps its built-in versions. */
async function siteContent() {
  try {
    const [[about], gallery, links] = await Promise.all([
      db("site_about?select=lede,pillars&limit=1"),
      db("gallery_photos?select=bw_path,colour_path,alt,width,height&order=sort.asc,created_at.asc&limit=60"),
      db("social_links?select=label,url&order=sort.asc&limit=12"),
    ]);
    return {
      about: about ? { lede: about.lede, pillars: about.pillars } : null,
      gallery: gallery.map((g) => ({ bw: galleryFile(g.bw_path), colour: galleryFile(g.colour_path), alt: g.alt, width: g.width, height: g.height })),
      links,
    };
  } catch (err) {
    console.error("content (site):", err.message);
    await reportError("content (site)", err);
    return { about: null, gallery: [], links: [] };
  }
}

async function handleGET() {
  const today = lagosToday();
  try {
    const [releases, videos, upcoming, past, site] = await Promise.all([
      // Same list, order and page links (slug) as /music, newest first.
      visibleReleases().then((rows) => rows.slice(0, 24)),
      db(`videos?select=id,title,youtube_id,thumbnail_path&published_on=lte.${today}&order=published_on.desc,created_at.desc&limit=8`),
      db(`shows?select=id,show_date,city,country,venue,kind,ticket_url,details&show_date=gte.${today}&order=show_date.asc&limit=12`),
      db(`shows?select=id,show_date,city,country,venue,kind,photo_path,clip_url&show_date=lt.${today}&order=show_date.desc&limit=12`),
      siteContent(),
    ]);
    return json(
      {
        releases: releases.map(({ cover_path, updated_at, ...r }) => ({ ...r, cover: picture(cover_path) })),
        videos: videos.map(({ thumbnail_path, ...v }) => ({ ...v, thumbnail: picture(thumbnail_path) })),
        upcoming,
        past: past.map(({ photo_path, ...s }) => ({ ...s, photo: picture(photo_path) })),
        ...site,
      },
      200,
      // A minute at the edge keeps the site fast; a release appears within a minute of midnight.
      { "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=60" },
    );
  } catch (err) {
    console.error("content:", err.message);
    await reportError("content", err);
    return json({ error: "unavailable" }, 502);
  }
}

export const GET = guard("content", handleGET);

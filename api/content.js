// Songs, videos, shows, About, gallery and footer links for the site. Reads with the server key and
// filters here, so a song with a future release date never leaves the server before its day.
import { db, env, json } from "./_lib/core.js";

/** Today's date in Lagos (UTC+1, no daylight saving): a song comes out at Lagos midnight. */
export const lagosToday = (now = Date.now()) => new Date(now + 3600_000).toISOString().slice(0, 10);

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
    return { about: null, gallery: [], links: [] };
  }
}

export async function GET() {
  const today = lagosToday();
  try {
    const [releases, videos, upcoming, past, site] = await Promise.all([
      db(`releases?select=id,title,line,description,cover_path,release_date,spotify_url,apple_url,ytmusic_url` +
        `&or=(release_date.is.null,release_date.lte.${today})&order=release_date.desc.nullslast,created_at.desc&limit=24`),
      db(`videos?select=id,title,youtube_id,thumbnail_path&published_on=lte.${today}&order=published_on.desc,created_at.desc&limit=8`),
      db(`shows?select=id,show_date,city,country,venue,kind,ticket_url,details&show_date=gte.${today}&order=show_date.asc&limit=12`),
      db(`shows?select=id,show_date,city,country,venue,kind,photo_path,clip_url&show_date=lt.${today}&order=show_date.desc&limit=12`),
      siteContent(),
    ]);
    return json(
      {
        releases: releases.map(({ cover_path, ...r }) => ({ ...r, cover: picture(cover_path) })),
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
    return json({ error: "unavailable" }, 502);
  }
}

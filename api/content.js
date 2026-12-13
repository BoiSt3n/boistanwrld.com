// Songs, videos and shows for the site. Reads with the server key and filters here,
// so a song with a future release date never leaves the server before its day.
import { db, env, json } from "./_lib/core.js";

/** Today's date in Lagos (UTC+1, no daylight saving): a song comes out at Lagos midnight. */
export const lagosToday = (now = Date.now()) => new Date(now + 3600_000).toISOString().slice(0, 10);

const picture = (path) =>
  path ? `${env("SUPABASE_URL").replace(/\/+$/, "")}/storage/v1/object/public/media/${path}` : null;

export async function GET() {
  const today = lagosToday();
  try {
    const [releases, videos, upcoming, past] = await Promise.all([
      db(`releases?select=id,title,line,description,cover_path,release_date,spotify_url,apple_url,ytmusic_url` +
        `&or=(release_date.is.null,release_date.lte.${today})&order=release_date.desc.nullslast,created_at.desc&limit=24`),
      db(`videos?select=id,title,youtube_id,thumbnail_path&published_on=lte.${today}&order=published_on.desc,created_at.desc&limit=8`),
      db(`shows?select=id,show_date,city,country,venue,kind,ticket_url,details&show_date=gte.${today}&order=show_date.asc&limit=12`),
      db(`shows?select=id,show_date,city,country,venue,kind,photo_path,clip_url&show_date=lt.${today}&order=show_date.desc&limit=12`),
    ]);
    return json(
      {
        releases: releases.map(({ cover_path, ...r }) => ({ ...r, cover: picture(cover_path) })),
        videos: videos.map(({ thumbnail_path, ...v }) => ({ ...v, thumbnail: picture(thumbnail_path) })),
        upcoming,
        past: past.map(({ photo_path, ...s }) => ({ ...s, photo: picture(photo_path) })),
      },
      200,
      // A minute at the edge keeps the site fast; a release appears within a minute of midnight.
      { "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=300" },
    );
  } catch (err) {
    console.error("content:", err.message);
    return json({ error: "unavailable" }, 502);
  }
}

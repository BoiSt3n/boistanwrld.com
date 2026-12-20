// /sitemap.xml, built from the database so every new letter and song is listed without anyone
// editing a file. Only what fans can already see is listed.
import { db } from "../core.js";
import { SITE, esc, visibleLetters, visibleReleases } from "../seo.js";
import { reportError } from "../notify.js";

const PAGE = 1000;
// The fixed pages, with the date each one last changed. Update the date when you edit a page.
const PAGES = [
  ["/", "2026-12-18", "1.0"],
  ["/music", null, "0.8"],
  ["/letters", null, "0.8"],
  ["/book", "2026-12-18", "0.6"],
  ["/privacy", "2026-12-18", "0.2"],
  ["/terms", "2026-12-10", "0.2"],
];

const day = (t) => (t ? String(t).slice(0, 10) : null);
const entry = (path, lastmod, priority) =>
  `  <url><loc>${esc(SITE + path)}</loc>${lastmod ? `<lastmod>${esc(lastmod)}</lastmod>` : ""}${priority ? `<priority>${priority}</priority>` : ""}</url>`;

export async function GET() {
  try {
    const letters = [];
    for (let offset = 0; ; offset += PAGE) {
      const batch = await db(visibleLetters("number,publish_at,updated_at", `&order=number.asc&limit=${PAGE}&offset=${offset}`));
      letters.push(...batch);
      if (batch.length < PAGE) break;
    }
    const releases = await visibleReleases();

    const newest = (dates) => dates.filter(Boolean).sort().at(-1) || null;
    const lettersDay = newest(letters.map((l) => day(l.updated_at || l.publish_at)));
    const musicDay = newest(releases.map((r) => day(r.updated_at)));
    const fixed = PAGES.map(([path, lastmod, p]) =>
      entry(path,
        path === "/letters" ? lettersDay
        : path === "/music" ? musicDay
        // The homepage shows the newest songs and letters, so it changes when they do.
        : path === "/" ? newest([lastmod, lettersDay, musicDay])
        : lastmod, p));

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[
  ...fixed,
  ...releases.map((r) => entry(`/music/${r.slug}`, day(r.updated_at), "0.7")),
  ...letters.map((l) => entry(`/letters/${l.number}`, day(l.updated_at || l.publish_at), "0.5")),
].join("\n")}
</urlset>
`;
    return new Response(xml, {
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        "Cache-Control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=3600",
      },
    });
  } catch (err) {
    console.error("sitemap:", err.message);
    await reportError("sitemap", err);
    // A failed sitemap must not look like an empty site: tell crawlers to come back.
    return new Response("Sitemap unavailable, try again shortly.\n", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Retry-After": "600", "Cache-Control": "no-store" },
    });
  }
}

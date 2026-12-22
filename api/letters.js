// Public letters: only what is published, or scheduled and now due.
import { db, json } from "./_lib/core.js";
import { reportError } from "./_lib/notify.js";
import { guard } from "./_lib/sentry.js";

const PAGE = 1000; // Supabase returns at most this many rows per request

async function handleGET() {
  try {
    const now = encodeURIComponent(new Date().toISOString());
    const query =
      "letters?select=number,title,body,category,featured,letter_categories(name)" +
      `&status=in.(published,scheduled)&publish_at=lte.${now}&order=number.asc`;
    const rows = [];
    for (let offset = 0; ; offset += PAGE) {
      const batch = await db(`${query}&limit=${PAGE}&offset=${offset}`);
      rows.push(...batch);
      if (batch.length < PAGE) break;
    }
    return json(
      rows.map((r) => ({
        id: r.number,
        theme: r.category,
        themeName: r.letter_categories?.name ?? r.category,
        letter: r.body,
        title: r.title,
        featured: r.featured,
      })),
      200,
      { "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=300" },
    );
  } catch (err) {
    console.error("letters:", err.message);
    await reportError("letters", err);
    return json({ error: "unavailable" }, 502);
  }
}

export const GET = guard("letters", handleGET);

// /letters (all letters, by theme) and /letters/42 (one letter): real pages that search engines can
// read and people can share. vercel.json rewrites both paths here. Only published letters appear.
import { db } from "../core.js";
import { reportError } from "../notify.js";
import {
  SITE, artistRef, breadcrumbs, esc, notFound, seoPage, snippet, unavailable, visibleLetters,
} from "../seo.js";

const PAGE = 1000;

/** Letter text as paragraphs: a blank line starts a new one, a single line break stays a line break. */
const paragraphs = (body) =>
  String(body).trim().split(/\n\s*\n/).map((p) => `<p>${esc(p.trim()).replace(/\n/g, "<br>")}</p>`).join("\n");

async function one(number) {
  const [rows, [prev], [next]] = await Promise.all([
    db(visibleLetters("number,title,body,category,publish_at,updated_at,letter_categories(name)", `&number=eq.${number}&limit=1`)),
    db(visibleLetters("number", `&number=lt.${number}&order=number.desc&limit=1`)),
    db(visibleLetters("number", `&number=gt.${number}&order=number.asc&limit=1`)),
  ]);
  const l = rows[0];
  if (!l) return notFound("letter");

  const n = l.number;
  const theme = l.letter_categories?.name ?? l.category;
  const name = l.title?.trim() || `Letter No. ${n}`;
  const line = snippet(l.body, 70);
  const path = `/letters/${n}`;
  const title = l.title?.trim() ? `${name}, Letter No. ${n} | BOI ST#N` : `“${line}” | Letter No. ${n} | BOI ST#N`;

  const steps = [
    prev ? `<a rel="prev" href="/letters/${prev.number}">← Letter No. ${prev.number}</a>` : "<span></span>",
    next ? `<a rel="next" href="/letters/${next.number}">Letter No. ${next.number} →</a>` : "<span></span>",
  ].join("");

  return seoPage({
    title,
    // Keep the ending whole so the artist and theme always show in the search snippet.
    description: (() => { const end = ` A letter from BOI ST#N on ${theme.toLowerCase()}.`; return snippet(l.body, 158 - end.length) + end; })(),
    path,
    ogType: "article",
    body: `<article class="letter-page">
<p class="page-kicker">Letter No. ${n} · ${esc(theme)}</p>
<h1>${esc(name)}</h1>
<div class="letter-body">
${paragraphs(l.body)}
</div>
<p class="letter-sign">BOI ST#N</p>
<div class="lost-links"><a href="/#letter-${n}">Read it on the site</a><a href="/letters#${esc(l.category)}">More on ${esc(theme.toLowerCase())}</a></div>
<nav class="letter-steps" aria-label="Other letters">${steps}</nav>
</article>`,
    jsonld: [
      {
        "@context": "https://schema.org",
        "@type": "CreativeWork",
        "@id": `${SITE}${path}`,
        url: `${SITE}${path}`,
        name,
        headline: snippet(l.title?.trim() || l.body, 110),
        text: l.body,
        genre: theme,
        inLanguage: "en",
        author: artistRef,
        datePublished: l.publish_at || undefined,
        dateModified: l.updated_at || undefined,
        isPartOf: { "@type": "CollectionPage", "@id": `${SITE}/letters`, name: "Letters from BOI ST#N" },
      },
      breadcrumbs([["BOI ST#N", "/"], ["Letters", "/letters"], [`Letter No. ${n}`, path]]),
    ],
  });
}

async function all() {
  const letters = [];
  for (let offset = 0; ; offset += PAGE) {
    const batch = await db(visibleLetters("number,title,body,category", `&order=number.asc&limit=${PAGE}&offset=${offset}`));
    letters.push(...batch);
    if (batch.length < PAGE) break;
  }
  const themes = await db("letter_categories?select=slug,name,position&order=position.asc,name.asc");

  const groups = themes
    .map((t) => ({ ...t, letters: letters.filter((l) => l.category === t.slug) }))
    .filter((g) => g.letters.length);
  // A letter whose theme has since been removed from the list still gets shown.
  const known = new Set(themes.map((t) => t.slug));
  const other = letters.filter((l) => !known.has(l.category));
  if (other.length) groups.push({ slug: "other", name: "More letters", letters: other });

  const list = groups.map((g) => `<section class="letter-group" id="${esc(g.slug)}" aria-labelledby="t-${esc(g.slug)}">
<h2 id="t-${esc(g.slug)}">${esc(g.name)} <span class="letter-count">${g.letters.length}</span></h2>
<ul class="letter-list">
${g.letters.map((l) => `<li><a href="/letters/${l.number}"><span class="letter-no">No. ${l.number}</span>${esc(snippet(l.title?.trim() || l.body, 90))}</a></li>`).join("\n")}
</ul>
</section>`).join("\n");

  const themeNames = groups.map((g) => g.name.toLowerCase());
  return seoPage({
    title: "Letters | BOI ST#N",
    description: snippet(
      `${letters.length} letters from BOI ST#N on ${themeNames.slice(0, 5).join(", ")}. Read them one at a time.`,
      158,
    ),
    path: "/letters",
    body: `<p class="page-kicker">Letters &amp; Journal</p>
<h1>Letters</h1>
<p class="page-meta">Things I was too proud, too scared or too broken to say out loud. ${letters.length} so far.</p>
<nav class="letter-themes" aria-label="Themes">${groups.map((g) => `<a href="#${esc(g.slug)}">${esc(g.name)}</a>`).join("")}</nav>
${list}`,
    jsonld: [
      {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        "@id": `${SITE}/letters`,
        url: `${SITE}/letters`,
        name: "Letters from BOI ST#N",
        inLanguage: "en",
        author: artistRef,
      },
      breadcrumbs([["BOI ST#N", "/"], ["Letters", "/letters"]]),
    ],
  });
}

export async function GET(request) {
  const raw = new URL(request.url).searchParams.get("n");
  try {
    if (raw === null || raw === "") return await all();
    // Only plain numbers: /letters/042 or /letters/abc are not letters.
    if (!/^[1-9]\d{0,6}$/.test(raw)) return notFound("letter");
    return await one(Number(raw));
  } catch (err) {
    console.error("letter page:", err.message);
    await reportError("letter page", err);
    return unavailable();
  }
}

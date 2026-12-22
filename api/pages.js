// One function for the pages search engines read (the Hobby plan allows 12 functions per deployment):
// /letters, /letters/42, /music, /music/duty-and-desire and /sitemap.xml. vercel.json rewrites them here.
import * as letters from "./_lib/pages/letters.js";
import * as music from "./_lib/pages/music.js";
import * as sitemap from "./_lib/pages/sitemap.js";
import { notFound } from "./_lib/seo.js";
import { guard } from "./_lib/sentry.js";

const PAGES = { letters, music, sitemap };

function handleGET(request) {
  const page = PAGES[new URL(request.url).searchParams.get("page")];
  return page ? page.GET(request) : notFound("page");
}

export const GET = guard("pages", handleGET);

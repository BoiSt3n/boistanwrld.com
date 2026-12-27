// The sitemap's date for a fixed page must match the "Last updated" line people see on it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const sitemap = readFileSync("api/_lib/pages/sitemap.js", "utf8");
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

for (const page of ["privacy", "terms"]) {
  test(`sitemap lastmod for /${page} matches the page`, () => {
    const [, day, month, year] = readFileSync(`Frontend/${page}.html`, "utf8").match(/Last updated (\d{1,2}) (\w+) (\d{4})/);
    const shown = `${year}-${String(MONTHS.indexOf(month) + 1).padStart(2, "0")}-${day.padStart(2, "0")}`;
    const [, listed] = sitemap.match(new RegExp(`\\["/${page}", "([\\d-]+)"`));
    assert.equal(listed, shown);
  });
}

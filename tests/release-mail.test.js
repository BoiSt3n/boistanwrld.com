import { test } from "node:test";
import assert from "node:assert/strict";
import { releaseButton, releaseDraft } from "../Frontend/admin/release-mail.js";

const today = "2026-12-15";

test("drafts a music mailing that links to the Music section", () => {
  const d = releaseDraft({ title: "STORM" }, "{song} is here.\n\nListen to {song}.");
  assert.deepEqual(d, {
    subject: "STORM is out now", body: "STORM is here.\n\nListen to STORM.", audience: "music", city: null,
    button_label: "Listen now", button_url: "https://boistanwrld.com/#music",
  });
});

test("a title with $ signs is copied as it is", () => {
  assert.equal(releaseDraft({ title: "My $& Pay" }, "{song}").body, "My $& Pay");
});

test("button is hidden for a song that isn't saved yet", () => {
  assert.equal(releaseButton(null, today).hidden, true);
});

test("button waits until release day", () => {
  const b = releaseButton({ release_date: "2026-12-20" }, today);
  assert.equal(b.disabled, true);
  assert.equal(b.text, "Email it from 20 December");
});

test("button works on release day and for songs with no date", () => {
  for (const release_date of [today, "2026-01-01", null]) {
    assert.deepEqual(releaseButton({ release_date }, today), { hidden: false, disabled: false, text: "Email subscribers about this song" });
  }
});

test("the saved message names the song and has nothing left to fill in", () => {
  const { body } = releaseDraft({ title: "STORM" });
  assert.match(body, /\n\nSTORM is out now\.\n\n/);
  assert.doesNotMatch(body, /\{song\}|\[/);
});

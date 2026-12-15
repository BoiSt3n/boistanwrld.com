// The "new song" email: a draft Stanley checks in Mailings before anything is sent.

// {song} becomes the song's title. The sign-off and unsubscribe line are added when it's sent.
// Stanley's own words; change them only when he asks.
export const RELEASE_MESSAGE = `Sometimes, a song is more than just music. It’s a feeling you couldn’t explain, words you couldn’t say, or a story you never quite got to tell.

I’ve poured a piece of myself into this one, and I hope somewhere between the lyrics and melodies, you find a piece of yourself too.

I don’t just want you to listen; I want you to feel. Maybe a line will remind you of someone, a melody will take you somewhere, or a lyric will say something you’ve struggled to put into words.

{song} is out now.

Give it a moment, give it your heart, and let it speak to you. Thank you for being part of this journey. Every listen means more than words can explain.`;

export const releaseDraft = (release, message = RELEASE_MESSAGE) => ({
  subject: `${release.title} is out now`,
  body: message.replaceAll("{song}", () => release.title),
  audience: "music",
  city: null,
  button_label: "Listen now",
  button_url: "https://boistanwrld.com/#music",
});

/** A song with a future date is still hidden on the site, so it can't be emailed yet. */
export function releaseButton(release, today) {
  if (!release) return { hidden: true, disabled: true, text: "" };
  if (release.release_date > today) {
    const day = new Date(`${release.release_date}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
    return { hidden: false, disabled: true, text: `Email it from ${day}` };
  }
  return { hidden: false, disabled: false, text: "Email subscribers about this song" };
}

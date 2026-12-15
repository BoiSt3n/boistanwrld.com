// The "new song" email: a draft Stanley checks in Mailings before anything is sent.

// {song} becomes the song's title. The sign-off and unsubscribe line are added when it's sent.
export const RELEASE_MESSAGE = "[Your release message goes here. {song} is replaced by the song's name.]";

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

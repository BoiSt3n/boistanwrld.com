// Opening the link only shows a page, so mail scanners can't confirm anyone. The button does.
import { badLink, clip, db, isUuid, page, plain, tokenFrom, trouble, visible } from "./_lib/core.js";
import { notifyAdmin, reportError } from "./_lib/notify.js";
import { guard } from "./_lib/sentry.js";

const find = async (token) =>
  (await db(`subscribers?token=eq.${token}&status=in.(pending,confirmed)&select=status,email,city,country,wants_letters,wants_music,wants_shows,wants_general`))[0];

const escapeHtml = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const box = (name, label, on) =>
  `<label class="pref"><input type="checkbox" name="${name}"${on ? " checked" : ""}> ${label}</label>`;

async function handleGET(request) {
  const token = tokenFrom(request);
  if (!isUuid(token)) return badLink();
  let person;
  try {
    person = await find(token);
    if (!person) return badLink();
  } catch (err) {
    console.error("confirm:", err.message);
    await reportError("confirm", err);
    return trouble();
  }
  // The same link sits at the bottom of every mailing, so a forwarded email could open this page.
  // Once confirmed, the city and country they gave aren't shown; empty fields keep what's saved.
  // Topic ticks do show the saved choice, or pressing Confirm again would turn everything back on.
  const confirmed = person.status === "confirmed";
  const shown = (v) => (confirmed ? "" : escapeHtml(v));
  const keep = confirmed ? ' placeholder="Leave empty to keep what you gave before"' : "";
  const pick = (name, label) => box(name, label, !confirmed || person[name] !== false);
  return page(
    "Confirm your email",
    `<p>Choose what you'd like to hear about.</p>
<form method="post" action="/api/confirm?token=${token}">
${pick("wants_letters", "New letters")}
${pick("wants_music", "New music")}
${pick("wants_shows", "Show dates")}
${pick("wants_general", "Other news")}
<label class="field">City (optional)<input name="city" maxlength="80" autocomplete="address-level2" value="${shown(person.city)}"${keep}></label>
<label class="field">Country (optional)<input name="country" maxlength="80" autocomplete="country-name" value="${shown(person.country)}"${keep}></label>
<button type="submit">Confirm</button>
</form>`,
  );
}

async function handlePOST(request) {
  const token = tokenFrom(request);
  if (!isUuid(token)) return badLink();
  // Only the confirm page's own form belongs here. A bot's empty or JSON request is not a site
  // fault, so it gets a plain refusal and never an error email (which would use up the daily quota).
  let form;
  try {
    form = await request.formData();
  } catch {
    return page("That didn't work", "<p>Open the link in your email again and press Confirm.</p>", 400);
  }
  try {
    const person = await find(token);
    if (!person) return badLink();
    const text = (name) => {
      const typed = clip(plain(String(form.get(name) || "")).replace(/\s+/g, " ").trim(), 80);
      return visible(typed) ? typed : null;
    };
    const place = (name) => text(name) ?? (person.status === "confirmed" ? person[name] : null);
    await db(`subscribers?token=eq.${token}&status=in.(pending,confirmed)`, {
      method: "PATCH",
      body: {
        status: "confirmed",
        // The first confirmation date is the consent record and the send order: keep it.
        confirmed_at: person.status === "confirmed" ? undefined : new Date().toISOString(),
        unsubscribed_at: null, // signed up again after unsubscribing: they're back
        wants_letters: form.has("wants_letters"),
        wants_music: form.has("wants_music"),
        wants_shows: form.has("wants_shows"),
        wants_general: form.has("wants_general"),
        city: place("city"),
        country: place("country"),
      },
    });
    if (person.status === "pending") {
      const wants = ["letters", "music", "shows", "general"].filter((k) => form.has(`wants_${k}`));
      await notifyAdmin(
        "Sign-up confirmed",
        [["Email", person.email], ["City", place("city")], ["Country", place("country")], ["Wants", wants.join(", ") || "nothing ticked"]],
        `confirm/${tokenFrom(request)}`,
        { routine: true },
      );
    }
    return page("You're in", "<p>The next letter will find you.</p>");
  } catch (err) {
    console.error("confirm:", err.message);
    await reportError("confirm", err);
    return trouble();
  }
}

export const GET = guard("confirm", handleGET);
export const POST = guard("confirm", handlePOST);

// Opening the link only shows a page, so mail scanners can't confirm anyone. The button does.
import { badLink, db, isUuid, page, tokenFrom, trouble } from "./_lib/core.js";

const find = async (token) =>
  (await db(`subscribers?token=eq.${token}&status=in.(pending,confirmed)&select=status,city,country`))[0];

const escapeHtml = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const box = (name, label) =>
  `<label class="pref"><input type="checkbox" name="${name}" checked> ${label}</label>`;

export async function GET(request) {
  const token = tokenFrom(request);
  if (!isUuid(token)) return badLink();
  let person;
  try {
    person = await find(token);
    if (!person) return badLink();
  } catch (err) {
    console.error("confirm:", err.message);
    return trouble();
  }
  return page(
    "Confirm your email",
    `<p>Choose what you'd like to hear about.</p>
<form method="post" action="/api/confirm?token=${token}">
${box("wants_letters", "New letters")}
${box("wants_music", "New music")}
${box("wants_shows", "Show dates")}
${box("wants_general", "Other news")}
<label class="field">City (optional)<input name="city" maxlength="80" autocomplete="address-level2" value="${escapeHtml(person.city)}"></label>
<label class="field">Country (optional)<input name="country" maxlength="80" autocomplete="country-name" value="${escapeHtml(person.country)}"></label>
<button type="submit">Confirm</button>
</form>`,
  );
}

export async function POST(request) {
  const token = tokenFrom(request);
  if (!isUuid(token)) return badLink();
  try {
    const form = await request.formData();
    if (!(await find(token))) return badLink();
    const text = (name) => String(form.get(name) || "").replace(/\s+/g, " ").trim().slice(0, 80) || null;
    await db(`subscribers?token=eq.${token}&status=in.(pending,confirmed)`, {
      method: "PATCH",
      body: {
        status: "confirmed",
        confirmed_at: new Date().toISOString(),
        wants_letters: form.has("wants_letters"),
        wants_music: form.has("wants_music"),
        wants_shows: form.has("wants_shows"),
        wants_general: form.has("wants_general"),
        city: text("city"),
        country: text("country"),
      },
    });
    return page("You're in", "<p>The next letter will find you.</p>");
  } catch (err) {
    console.error("confirm:", err.message);
    return trouble();
  }
}

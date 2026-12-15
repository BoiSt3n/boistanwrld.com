// Join the list. Nobody is added until they confirm from their own inbox.
import { allow, db, env, hash, ipKey, json } from "./_lib/core.js";
import { sendConfirmation } from "./_lib/email.js";

export async function POST(request) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return json({ error: "invalid" }, 415);
  }
  let input;
  try {
    const raw = await request.text();
    if (raw.length > 2000) return json({ error: "invalid" }, 413);
    input = JSON.parse(raw);
  } catch {
    return json({ error: "invalid" }, 400);
  }
  if (input?.honeypot) return json({ ok: true }); // a bot filled the hidden field

  const email = typeof input?.email === "string" ? input.email.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(email)) {
    return json({ error: "email" }, 400);
  }
  // "Bring me to your city" sends a city too. Kept short and plain; it is shown back only as text.
  const city = typeof input?.city === "string" ? input.city.replace(/\s+/g, " ").trim().slice(0, 80) || null : null;

  if (!env("RESEND_API_KEY") || !env("EMAIL_FROM") || !env("SITE_URL")) {
    console.error("subscribe: email is not configured");
    return json({ error: "unavailable" }, 503);
  }

  try {
    // Every sign-up sends an email, so these caps also protect the email plan's daily quota
    // (and the site's sending reputation) from a script signing up made-up addresses.
    const within =
      (await allow(`sub:ip:${ipKey(request)}`, 5, 3600)) &&
      (await allow(`sub:to:${hash(email)}`, 2, 86400)) &&
      (await allow("sub:all", 30, 3600)) &&
      (await allow("sub:day", 80, 86400));
    if (!within) return json({ error: "slow_down" }, 429);

    const where = `subscribers?email=eq.${encodeURIComponent(email)}`;
    // Creates the row if it is new; an existing row is left exactly as it is.
    await db("subscribers?on_conflict=email", {
      method: "POST",
      body: city ? { email, city } : { email },
      prefer: "resolution=ignore-duplicates",
    });
    const [person] = await db(`${where}&select=status,token`);

    if (person.status === "unsubscribed") {
      await db(where, {
        method: "PATCH",
        body: { status: "pending", consent_at: new Date().toISOString(), unsubscribed_at: null },
      });
    }
    // A city is only taken from a brand-new sign-up. After that it changes only on the person's own
    // confirm page, so nobody can change someone else's city by typing their email.
    // Same reply whether or not the address was already on the list.
    if (person.status !== "confirmed") await sendConfirmation(email, person.token);
    return json({ ok: true });
  } catch (err) {
    console.error("subscribe:", err.message);
    return json({ error: "unavailable" }, 502);
  }
}

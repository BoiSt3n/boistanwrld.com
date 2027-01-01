// Join the list. Nobody is added until they confirm from their own inbox.
import { allow, clip, db, env, hash, ipKey, json, plain, visible } from "./_lib/core.js";
import { sendConfirmation } from "./_lib/email.js";
import { notifyAdmin, reportError } from "./_lib/notify.js";
import { mailProblem, needsLookup, quickProblem } from "./_lib/email-check.js";
import { guard } from "./_lib/sentry.js";

/** The mailbox an address delivers to, for the per-person cap only: "a.b+x@gmail.com" is "ab@gmail.com". */
export const inbox = (email) => {
  const [local, domain] = email.replace(/\+[^@]*(?=@)/, "").split("@");
  return /^(gmail|googlemail)\.com$/.test(domain) ? `${local.replaceAll(".", "")}@gmail.com` : `${local}@${domain}`;
};

async function handlePOST(request) {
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

  const email = plain(input?.email).trim().toLowerCase();
  // A typo'd, throwaway or placeholder address is turned away before anything is saved or sent,
  // and without using up one of the visitor's tries.
  const problem = quickProblem(email);
  if (problem) return json({ error: "email", ...problem }, 400);
  // "Bring me to your city" sends a city too. Kept short and plain; it is shown back only as text.
  const typed = clip(plain(input?.city).replace(/\s+/g, " ").trim(), 80);
  const city = visible(typed) ? typed : null;

  if (!env("RESEND_API_KEY") || !env("EMAIL_FROM") || !env("SITE_URL")) {
    console.error("subscribe: email is not configured");
    await reportError("subscribe", new Error("email is not configured: check RESEND_API_KEY, EMAIL_FROM and SITE_URL on Vercel"));
    return json({ error: "unavailable" }, 503);
  }

  try {
    // Asking DNS whether a domain takes mail has its own, roomier cap: a made-up domain doesn't use up
    // a sign-up try, but nobody can make the site run lookups without limit.
    if (needsLookup(email)) {
      if (!(await allow(`mail:ip:${ipKey(request)}`, 20, 3600))) return json({ error: "slow_down" }, 429);
      const noMail = await mailProblem(email);
      if (noMail) return json({ error: "email", ...noMail }, 400);
    }

    // Every sign-up sends an email, so these caps also protect the email plan's daily quota
    // (and the site's sending reputation) from a script signing up made-up addresses.
    const toKey = `sub:to:${hash(inbox(email))}`;
    const within =
      (await allow(`sub:ip:${ipKey(request)}`, 5, 3600)) &&
      // A daily cap per network too, so one address can't use up the whole day's sign-ups for everyone.
      (await allow(`sub:ipday:${ipKey(request)}`, 8, 86400)) &&
      (await allow(toKey, 2, 86400)) &&
      (await allow("sub:all", 30, 3600)) &&
      (await allow("sub:day", 70, 86400));
    if (!within) return json({ error: "slow_down" }, 429);

    const where = `subscribers?email=eq.${encodeURIComponent(email)}`;
    // Creates the row if it is new; an existing row is left exactly as it is.
    await db("subscribers?on_conflict=email", {
      method: "POST",
      body: city ? { email, city } : { email },
      prefer: "resolution=ignore-duplicates",
    });
    const [person] = await db(`${where}&select=status,token,city`);
    if (!person) throw new Error("sign-up row not found"); // removed a moment ago: "try again" is right

    if (person.status !== "confirmed") {
      // Signing up again starts a fresh 7 days to confirm (unconfirmed sign-ups are then removed).
      // An earlier unsubscribe date is kept: if this one isn't confirmed, they go back to unsubscribed.
      await db(`${where}&status=in.(pending,unsubscribed)`, {
        method: "PATCH",
        body: { status: "pending", consent_at: new Date().toISOString() },
      });
      // A city is only taken from a brand-new sign-up. After that it changes only on the person's own
      // confirm page, so nobody can change someone else's city by typing their email.
      try {
        await sendConfirmation(email, person.token);
      } catch (err) {
        // Nothing arrived, so don't count it against this inbox's two a day (the network caps still apply).
        await db(`rate_limits?key=eq.${encodeURIComponent(toKey)}`, { method: "DELETE" }).catch(() => {});
        throw err;
      }
      // The city that was saved, which for an address already on file isn't the one just typed.
      await notifyAdmin(
        person.city ? "New sign-up with a city request" : "New sign-up",
        [["Email", email], ["City", person.city], ["Status", "waiting for them to confirm"]],
        `signup/${hash(email)}/${new Date().toISOString().slice(0, 10)}`,
        { routine: true },
      );
    }
    // Same reply whether or not the address was already on the list.
    return json({ ok: true });
  } catch (err) {
    console.error("subscribe:", err.message);
    await reportError("subscribe", err);
    return json({ error: "unavailable" }, 502);
  }
}

export const POST = guard("subscribe", handlePOST);

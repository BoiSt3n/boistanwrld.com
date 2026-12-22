// GET shows a button; POST (the button, or a mail app's one-click) unsubscribes.
import { badLink, db, isUuid, page, tokenFrom, trouble } from "./_lib/core.js";
import { notifyAdmin, reportError } from "./_lib/notify.js";
import { guard } from "./_lib/sentry.js";

function handleGET(request) {
  const token = tokenFrom(request);
  if (!isUuid(token)) return badLink();
  return page(
    "Unsubscribe",
    `<p>Stop all emails from BOI ST#N?</p>
<form method="post" action="/api/unsubscribe?token=${token}"><button type="submit">Unsubscribe</button></form>`,
  );
}

async function handlePOST(request) {
  const token = tokenFrom(request);
  if (!isUuid(token)) return badLink();
  try {
    const done = () => page("You're unsubscribed", "<p>No more emails. The letters stay open on the site whenever you want them.</p>");
    // Only someone still on the list changes. A second press (or a mail app sending its one-click
    // unsubscribe again) keeps the first date and doesn't email the inbox again.
    const changed = await db(`subscribers?token=eq.${token}&status=in.(pending,confirmed)`, {
      method: "PATCH",
      body: { status: "unsubscribed", unsubscribed_at: new Date().toISOString() },
      prefer: "return=representation",
    });
    if (!changed.length) {
      const [already] = await db(`subscribers?token=eq.${token}&select=status`);
      return already ? done() : badLink();
    }
    await notifyAdmin("Someone unsubscribed", [["Email", changed[0].email]], `unsub/${token}`, { routine: true });
    return done();
  } catch (err) {
    console.error("unsubscribe:", err.message);
    await reportError("unsubscribe", err);
    return trouble();
  }
}

export const GET = guard("unsubscribe", handleGET);
export const POST = guard("unsubscribe", handlePOST);

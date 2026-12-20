// GET shows a button; POST (the button, or a mail app's one-click) unsubscribes.
import { badLink, db, isUuid, page, tokenFrom, trouble } from "./_lib/core.js";
import { notifyAdmin, reportError } from "./_lib/notify.js";

export function GET(request) {
  const token = tokenFrom(request);
  if (!isUuid(token)) return badLink();
  return page(
    "Unsubscribe",
    `<p>Stop all emails from BOI ST#N?</p>
<form method="post" action="/api/unsubscribe?token=${token}"><button type="submit">Unsubscribe</button></form>`,
  );
}

export async function POST(request) {
  const token = tokenFrom(request);
  if (!isUuid(token)) return badLink();
  try {
    const changed = await db(`subscribers?token=eq.${token}`, {
      method: "PATCH",
      body: { status: "unsubscribed", unsubscribed_at: new Date().toISOString() },
      prefer: "return=representation",
    });
    if (!changed.length) return badLink();
    await notifyAdmin("Someone unsubscribed", [["Email", changed[0].email]], `unsub/${token}`, { routine: true });
    return page("You're unsubscribed", "<p>No more emails. The letters stay open on the site whenever you want them.</p>");
  } catch (err) {
    console.error("unsubscribe:", err.message);
    await reportError("unsubscribe", err);
    return trouble();
  }
}

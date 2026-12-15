import { env } from "./core.js";

export async function sendConfirmation(to, token) {
  const site = env("SITE_URL").replace(/\/+$/, "");
  const confirm = `${site}/api/confirm?token=${token}`;
  const stop = `${site}/api/unsubscribe?token=${token}`;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(8000),
    body: JSON.stringify({
      from: env("EMAIL_FROM"),
      to: [to],
      subject: "Confirm your place for the letters",
      text: `Someone, hopefully you, asked for letters from BOI ST#N.\n\nConfirm here:\n${confirm}\n\nIf it wasn't you, ignore this email and nothing else will be sent.\n\nUnsubscribe: ${stop}\n`,
      html: `<div style="background:#0B0B0B;color:#F5F5F5;padding:32px 24px;font-family:Outfit,Arial,sans-serif;line-height:1.6">
<p style="color:#D4AF37;margin:0 0 16px">BOI ST#N</p>
<p>Someone, hopefully you, asked for letters from BOI ST#N.</p>
<p><a href="${confirm}" style="color:#D4AF37;font-size:18px">Confirm my email</a></p>
<p style="color:#A8A8A8;font-size:13px">If it wasn't you, ignore this email and nothing else will be sent.<br><a href="${stop}" style="color:#A8A8A8">Unsubscribe</a></p>
</div>`,
      headers: { "List-Unsubscribe": `<${stop}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
    }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}`);
}

/* ---------- Mailings ---------- */
export const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** A mailing as one person receives it. Everything typed in /admin is treated as plain text. */
export function mailingEmail(mailing, token) {
  const site = env("SITE_URL").replace(/\/+$/, "");
  const stop = `${site}/api/unsubscribe?token=${token}`;
  const paragraphs = mailing.body.trim().split(/\n\s*\n/);
  const button = mailing.button_url && mailing.button_label ? { label: mailing.button_label, url: mailing.button_url } : null;

  const text = [
    paragraphs.join("\n\n"),
    button ? `${button.label}: ${button.url}` : "",
    "With love,\nBOI ST#N",
    `You're getting this because you signed up at boistanwrld.com.\nUnsubscribe: ${stop}`,
  ].filter(Boolean).join("\n\n") + "\n";

  const html = `<div style="background:#0B0B0B;color:#F5F5F5;padding:32px 24px;font-family:Outfit,Arial,sans-serif;font-size:16px;line-height:1.65">
<p style="color:#D4AF37;margin:0 0 24px;letter-spacing:.2em;font-size:12px">BOI ST#N</p>
${paragraphs.map((p) => `<p style="margin:0 0 16px">${escapeHtml(p).replace(/\n/g, "<br>")}</p>`).join("\n")}
${button ? `<p style="margin:24px 0"><a href="${escapeHtml(button.url)}" style="display:inline-block;background:#D4AF37;color:#0B0B0B;padding:12px 20px;text-decoration:none;font-weight:600">${escapeHtml(button.label)}</a></p>` : ""}
<p style="color:#D4AF37;margin:24px 0 0">With love,<br>BOI ST#N</p>
<p style="color:#A8A8A8;font-size:13px;margin:32px 0 0">You're getting this because you signed up at boistanwrld.com.<br><a href="${stop}" style="color:#A8A8A8">Unsubscribe</a></p>
</div>`;

  return {
    from: env("EMAIL_FROM"),
    subject: mailing.subject.replace(/[\r\n\t]+/g, " ").trim(),
    text,
    html,
    headers: { "List-Unsubscribe": `<${stop}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  };
}

/**
 * Sends up to 100 emails in one request. The idempotency key makes a retry of the
 * same batch a no-op on Resend's side, so an interrupted send never doubles up.
 * Returns { ids } or { quota: true } when the plan's daily or monthly limit is reached.
 */
export async function sendBatch(emails, idempotencyKey) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch("https://api.resend.com/emails/batch", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env("RESEND_API_KEY")}`,
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      signal: AbortSignal.timeout(20000),
      body: JSON.stringify(emails),
    });
    const data = await res.json().catch(() => null);
    if (res.ok) return { ids: (data?.data || []).map((d) => d.id) };
    if (res.status === 429 && /quota/.test(data?.name || "")) return { quota: true };
    if (res.status === 429 && attempt < 2) { await new Promise((r) => setTimeout(r, 1000 * (attempt + 1))); continue; }
    // Status and error name only: Resend's message text can include addresses.
    throw new Error(`Resend ${res.status}${data?.name ? ` ${data.name}` : ""}`);
  }
}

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

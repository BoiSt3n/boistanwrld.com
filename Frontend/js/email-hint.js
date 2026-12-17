/* When the server turns an email away, say why in plain words. For a typo (gmsil.com, gmial.com)
 * it sends back the fixed address: one tap fills it in and sends again. Built with text nodes only,
 * so nothing typed can run as code. */
const SAY = {
  throwaway: "Please use an email you'll keep. Temporary inboxes don't get the letters.",
  no_mail: "That email can't receive mail. Please check it.",
};

/**
 * @param status  the form's status line
 * @param reply   the server's 400 reply: { reason, suggest? }
 * @param field   the email input
 * @param say     wording to use instead of the defaults, by reason
 */
export function explainEmail(status, reply, field, say = {}) {
  field.setAttribute("aria-invalid", "true");
  if (reply?.reason === "typo" && typeof reply.suggest === "string") {
    const fix = document.createElement("button");
    fix.type = "button";
    fix.className = "email-fix";
    fix.textContent = reply.suggest;
    fix.addEventListener("click", () => {
      field.value = reply.suggest;
      field.removeAttribute("aria-invalid");
      field.dispatchEvent(new Event("input", { bubbles: true })); // keeps any saved draft in step
      // Focus moves to the send button: this one disappears once sending starts.
      const send = field.form.querySelector("[type=submit]");
      send?.focus();
      if (field.form.requestSubmit) field.form.requestSubmit();
      else send?.click();
    });
    // Focus stays put so the suggestion isn't hidden behind a phone keyboard.
    status.replaceChildren("Did you mean ", fix, "?");
    return;
  }
  status.textContent = say[reply?.reason] ?? SAY[reply?.reason] ?? "Please check that email address.";
  field.focus();
}

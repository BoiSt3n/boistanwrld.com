// Catches addresses that look right but can't reach a real person: a misspelt big inbox
// (gmsil.com, gmial.com), a placeholder or throwaway inbox, or a domain with no mail server.
// Some misspelt domains do take mail (gmsil.com catches anything sent to it), so a lookup alone
// isn't enough; the typo check comes first. Nothing here saves or sends anything.
//
// Two steps, so the forms can rate-limit the slow one:
//   quickProblem(email)  instant: shape, typo, placeholder, throwaway, names that never take mail
//   mailProblem(email)   a DNS lookup, only for domains that aren't a known big inbox
import { Resolver } from "node:dns/promises";

export const SHAPE = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;

// The inboxes most fans use. A domain one slip away from one of these is a typo...
const PROVIDERS = ["gmail.com", "yahoo.com", "hotmail.com", "outlook.com", "icloud.com"];
// ...unless it is a real inbox of its own that happens to sit one slip away. If a real fan is
// ever turned away as a "typo", add their domain here.
const REAL_NEIGHBOURS = new Set(["mail.com", "email.com", "ymail.com", "cloud.com"]);

// Placeholder domains and temporary inboxes nobody reads a week later (subdomains included).
// Forwarding services that pass mail on to a real inbox aren't listed.
const THROWAWAY = new Set([
  "example.com", "example.org", "example.net", "test.com",
  "mailinator.com", "guerrillamail.com", "guerrillamail.info", "guerrillamail.net", "sharklasers.com", "grr.la",
  "10minutemail.com", "temp-mail.org", "temp-mail.io", "tempmail.com", "tempmailo.com", "tempail.com",
  "yopmail.com", "getnada.com", "dispostable.com", "maildrop.cc", "throwawaymail.com", "fakeinbox.com",
  "mailnesia.com", "mintemail.com", "emailondeck.com", "mohmal.com", "discard.email", "mail.tm",
  "mytemp.email", "emailfake.com", "fakemail.net",
]);
// The form's own placeholder text, sent as it is.
const PLACEHOLDERS = new Set(["you@email.com"]);
// Names that never receive mail from the internet: reserved (RFC 2606, 6761, 8375, 9476) and
// private-network names. These are refused without a lookup, so the site never asks about them.
const NO_MAIL_ENDINGS = [
  ".test", ".example", ".invalid", ".localhost", ".local", ".localdomain", ".internal", ".arpa",
  ".onion", ".alt", ".lan", ".home", ".corp",
];

/** True when `a` is exactly one typing slip from `b`: one letter wrong, missing, extra, or two swapped. */
export function oneSlip(a, b) {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length === b.length) {
    if (a.slice(i + 1) === b.slice(i + 1)) return true; // one letter wrong
    return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2); // two swapped
  }
  const [long, short] = a.length > b.length ? [a, b] : [b, a];
  return long.slice(i + 1) === short.slice(i); // one letter missing or extra
}

/** The big inbox this domain is probably a typo of, or null. */
export function typoOf(domain) {
  if (REAL_NEIGHBOURS.has(domain) || PROVIDERS.includes(domain)) return null;
  return PROVIDERS.find((p) => oneSlip(domain, p)) ?? null;
}

/** The domain or one of its parents is on the list (x.mailinator.com counts as mailinator.com). */
const listed = (domain, list) => domain.split(".").some((_, i, parts) => list.has(parts.slice(i).join(".")));
const known = (domain) => PROVIDERS.includes(domain) || REAL_NEIGHBOURS.has(domain);
const domainOf = (email) => email.slice(email.lastIndexOf("@") + 1);

/**
 * The instant checks. null when nothing is wrong so far; otherwise { reason, suggest? }:
 * "shape" (not an email), "typo" (with the fixed address), "throwaway", or "no_mail".
 * `email` must already be trimmed and lower-case.
 */
export function quickProblem(email) {
  if (typeof email !== "string" || email.length > 254 || !SHAPE.test(email)) return { reason: "shape" };
  if (PLACEHOLDERS.has(email)) return { reason: "throwaway" };
  const at = email.lastIndexOf("@");
  const local = email.slice(0, at);
  const typed = email.slice(at + 1);
  const domain = typed.replace(/\.+$/, "");
  const fixed = typoOf(domain) ?? (domain !== typed ? domain : null); // "gmail.com." is a slip too
  if (fixed) return { reason: "typo", suggest: `${local}@${fixed}` };
  if (listed(domain, THROWAWAY)) return { reason: "throwaway" };
  // An address at a reserved or private name, or at an IP address, can't reach a fan.
  if (NO_MAIL_ENDINGS.some((end) => domain.endsWith(end)) || /[[\]:]/.test(domain) || /\.\d+$/.test(domain)) {
    return { reason: "no_mail" };
  }
  return null;
}

/** Whether mailProblem would look this address up (it skips the big inboxes). */
export const needsLookup = (email) => !known(domainOf(email));

const OK_CODES = new Set(["ENODATA", "ENOTFOUND"]);

/**
 * true: the domain takes mail. false: it can't. null: couldn't tell (DNS trouble or too slow).
 * Gives up after `limitMs` whatever the domain's name servers do.
 */
export async function lookupMail(domain, dns = new Resolver({ timeout: 1000, tries: 2 }), limitMs = 2500) {
  let timer;
  const late = new Promise((resolve) => { timer = setTimeout(resolve, limitMs, "late"); });
  try {
    const result = await Promise.race([late, answerMail(domain, dns)]);
    if (result === "late") { dns.cancel?.(); return null; }
    return result;
  } finally {
    clearTimeout(timer);
  }
}

async function answerMail(domain, dns) {
  const answer = async (ask) => {
    try { return (await ask()).length > 0; }
    catch (err) { if (OK_CODES.has(err.code)) return false; throw err; }
  };
  try {
    let missing = false;
    try {
      const mx = await dns.resolveMx(domain);
      // A "null MX" (RFC 7505) is a domain saying outright that it takes no mail.
      if (mx.length === 1 && (mx[0].exchange === "" || mx[0].exchange === ".")) return false;
      if (mx.length) return true;
    } catch (err) {
      if (!OK_CODES.has(err.code)) throw err;
      missing = err.code === "ENOTFOUND"; // no such domain at all: no need to ask for its address
    }
    // No MX record: mail goes to the domain's own address, if it has one.
    if (!missing && ((await answer(() => dns.resolve4(domain))) || (await answer(() => dns.resolve6(domain))))) return true;
    // Before turning someone away, make sure DNS itself works: if gmail.com can't be found either,
    // the lookup is broken, not the address.
    return (await answer(() => dns.resolveMx("gmail.com"))) ? false : null;
  } catch {
    return null;
  }
}

// Answers kept for an hour per server instance, so the same domain isn't asked about again and again.
const remembered = new Map();
const KEEP_MS = 3600_000;

let canReceive = lookupMail;
/** Tests swap the DNS lookup for a stand-in. */
export const useMailLookup = (fn) => { canReceive = fn ?? lookupMail; remembered.clear(); };

/** The DNS step. Only a clear "this domain takes no mail" turns someone away. */
export async function mailProblem(email) {
  const domain = domainOf(email);
  if (known(domain)) return null;
  const kept = remembered.get(domain);
  let ok = kept && Date.now() - kept.at < KEEP_MS ? kept.ok : undefined;
  if (ok === undefined) {
    ok = await canReceive(domain);
    if (ok !== null) {
      if (remembered.size >= 500) remembered.delete(remembered.keys().next().value);
      remembered.set(domain, { ok, at: Date.now() });
    }
  }
  return ok === false ? { reason: "no_mail" } : null;
}

/** Both steps, for callers that don't rate-limit between them. */
export const emailProblem = async (email) => quickProblem(email) ?? (await mailProblem(email));

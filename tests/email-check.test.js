import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { emailProblem, lookupMail, mailProblem, needsLookup, oneSlip, quickProblem, typoOf, useMailLookup } from "../api/_lib/email-check.js";

let looked;
beforeEach(() => {
  looked = [];
  useMailLookup(async (domain) => { looked.push(domain); return !domain.startsWith("nomail"); });
});

test("one slip: a wrong, missing, extra or swapped letter, and nothing further", () => {
  for (const typo of ["gmsil.com", "gmai.com", "gmaill.com", "gmial.com", "gamil.com", "gmail.co", "gmail.con", "gmail.cmo", "gmail..com", "gmail.com."]) {
    assert.equal(oneSlip(typo, "gmail.com"), true, typo);
  }
  for (const other of ["gmail.com", "gm.com", "gmx.com", "gmial.co", "outlook.com"]) {
    assert.equal(oneSlip(other, "gmail.com"), false, other);
  }
});

test("typos of the big inboxes get the fixed address back", async () => {
  assert.deepEqual(await emailProblem("maijhenie@gmsil.com"), { reason: "typo", suggest: "maijhenie@gmail.com" });
  assert.equal(typoOf("yaho.com"), "yahoo.com");
  assert.equal(typoOf("hotmial.com"), "hotmail.com");
  assert.equal(typoOf("outlok.com"), "outlook.com");
  assert.equal(typoOf("icloud.co"), "icloud.com");
  assert.deepEqual(looked, [], "a typo is caught without a DNS lookup");
});

test("real inboxes that sit one slip from a big one are left alone", async () => {
  for (const email of ["a@gmail.com", "a@ymail.com", "a@email.com", "a@mail.com", "a@cloud.com", "a@yahoo.ca", "a@hotmail.fr"]) {
    assert.equal(await emailProblem(email), null, email);
  }
});

test("placeholders, throwaway inboxes and names that can't take mail are refused without a lookup", async () => {
  for (const email of ["you@email.com", "a@example.com", "a@test.com", "a@mailinator.com", "a@yopmail.com", "a@x.mailinator.com"]) {
    assert.deepEqual(await emailProblem(email), { reason: "throwaway" }, email);
  }
  for (const email of ["a@b.test", "a@shop.invalid", "a@pc.local", "a@metadata.google.internal", "a@router.home.arpa", "a@127.0.0.1", "a@[1.2.3.4]"]) {
    assert.deepEqual(await emailProblem(email), { reason: "no_mail" }, email);
  }
  assert.deepEqual(looked, []);
});

test("a trailing dot is a slip too: the address comes back without it", () => {
  assert.deepEqual(quickProblem("a@gmail.com."), { reason: "typo", suggest: "a@gmail.com" });
  assert.deepEqual(quickProblem("a@gmsil.com."), { reason: "typo", suggest: "a@gmail.com" });
  assert.deepEqual(quickProblem("a@mailinator.com."), { reason: "typo", suggest: "a@mailinator.com" });
  assert.deepEqual(quickProblem("a@mailinator.com"), { reason: "throwaway" });
});

test("big inboxes skip the lookup; other domains are looked up once and remembered", async () => {
  assert.equal(needsLookup("a@gmail.com"), false);
  assert.equal(needsLookup("a@venue.ng"), true);
  assert.equal(await mailProblem("a@gmail.com"), null);
  await mailProblem("a@venue.ng");
  await mailProblem("b@venue.ng");
  assert.deepEqual(looked, ["venue.ng"]);
  // "Couldn't tell" isn't remembered: the next sign-up asks again.
  looked = [];
  useMailLookup(async (d) => { looked.push(d); return null; });
  await mailProblem("a@slow.ng");
  await mailProblem("a@slow.ng");
  assert.deepEqual(looked, ["slow.ng", "slow.ng"]);
});

test("a domain with no mail server is refused; DNS trouble lets the person through", async () => {
  assert.deepEqual(await emailProblem("a@nomail-here.co"), { reason: "no_mail" });
  assert.equal(await emailProblem("a@venue.ng"), null);
  useMailLookup(async () => null);
  assert.equal(await emailProblem("a@venue.ng"), null);
});

test("not an email at all", async () => {
  for (const email of ["", "nope", "a@b", "<script>@x.com", "a b@c.com", `${"a".repeat(250)}@b.co`, null]) {
    assert.deepEqual(await emailProblem(email), { reason: "shape" }, String(email));
  }
});

// A stand-in for node:dns. Each answer is a list of records, or an error code to throw.
const fakeDns = (zone) => {
  const ask = (type) => async (name) => {
    const a = zone[`${type} ${name}`] ?? "ENOTFOUND";
    if (typeof a === "string") throw Object.assign(new Error(a), { code: a });
    return a;
  };
  return { resolveMx: ask("MX"), resolve4: ask("A"), resolve6: ask("AAAA") };
};
const gmail = { "MX gmail.com": [{ exchange: "gmail-smtp-in.l.google.com", priority: 5 }] };

test("DNS lookup: MX, fallback to the domain's own address, null MX, and broken DNS", async () => {
  assert.equal(await lookupMail("venue.ng", fakeDns({ ...gmail, "MX venue.ng": [{ exchange: "mx.venue.ng", priority: 10 }] })), true);
  assert.equal(await lookupMail("venue.ng", fakeDns({ ...gmail, "MX venue.ng": "ENODATA", "A venue.ng": ["1.2.3.4"] })), true);
  assert.equal(await lookupMail("venue.ng", fakeDns({ ...gmail, "MX venue.ng": "ENODATA", "A venue.ng": "ENODATA", "AAAA venue.ng": ["::1"] })), true);
  assert.equal(await lookupMail("venue.ng", fakeDns({ ...gmail, "MX venue.ng": [{ exchange: "", priority: 0 }] })), false);
  assert.equal(await lookupMail("made-up.xyz", fakeDns(gmail)), false);
  // Nothing found, not even gmail.com: DNS is broken, so don't blame the address.
  assert.equal(await lookupMail("made-up.xyz", fakeDns({})), null);
  assert.equal(await lookupMail("venue.ng", fakeDns({ ...gmail, "MX venue.ng": "ESERVFAIL" })), null);
  assert.equal(await lookupMail("venue.ng", fakeDns({ ...gmail, "MX venue.ng": "ETIMEOUT" })), null);
});

test("DNS lookup: a domain that doesn't exist isn't asked for its address", async () => {
  const asked = [];
  const dns = fakeDns(gmail);
  for (const k of ["resolveMx", "resolve4", "resolve6"]) { const f = dns[k]; dns[k] = (n) => { asked.push(`${k} ${n}`); return f(n); }; }
  assert.equal(await lookupMail("made-up.xyz", dns), false);
  assert.deepEqual(asked, ["resolveMx made-up.xyz", "resolveMx gmail.com"]);
});

test("DNS lookup: name servers that never answer can't hold the form: it gives up and lets them through", async () => {
  let cancelled = false;
  const never = () => new Promise(() => {});
  const dns = { resolveMx: never, resolve4: never, resolve6: never, cancel: () => { cancelled = true; } };
  const started = Date.now();
  assert.equal(await lookupMail("slow.ng", dns, 50), null);
  assert.ok(Date.now() - started < 1000);
  assert.equal(cancelled, true);
});

import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as alert from "../api/admin/session-alert.js";

const ADMIN = "11111111-1111-4111-8111-111111111111", OTHER = "22222222-2222-4222-8222-222222222222";
const SECRET = "s".repeat(32);
let sent;
beforeEach(() => {
  Object.assign(process.env, {
    SUPABASE_URL: "https://db.test", SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x", SUPABASE_SECRET_KEY: "sb_secret_x",
    RESEND_API_KEY: "re_x", EMAIL_FROM: "BOI <a@b.test>", SITE_URL: "https://site.test/", SIGNIN_HOOK_SECRET: SECRET,
  });
  sent = [];
  console.error = () => {};
});
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url);
  if (u.host === "api.resend.com") { sent.push(JSON.parse(init.body)); return Response.json({ id: "e1" }); }
  if (u.pathname.endsWith("/rpc/rate_hit")) return Response.json(true);
  if (u.pathname.endsWith("/admins")) return Response.json(u.search.includes(ADMIN) ? [{ user_id: ADMIN }] : []);
  if (u.pathname === `/auth/v1/admin/users/${ADMIN}`) return Response.json({ id: ADMIN, email: "me@b.test" });
  throw new Error(`unexpected ${u.pathname}`);
};
const post = (secret, body) => alert.POST(new Request("https://site.test/api/admin/session-alert", {
  method: "POST", headers: { "Content-Type": "application/json", ...(secret ? { "x-hook-secret": secret } : {}) }, body: JSON.stringify(body),
}));

test("session alert: the database's call with the right secret emails the inbox", async () => {
  const res = await post(SECRET, { user_id: ADMIN, ip: "9.9.9.9", user_agent: "Safari" });
  assert.equal(res.status, 200);
  assert.equal(sent.length, 1);
  assert.match(sent[0].subject, /^Admin password sign-in/);
  assert.match(sent[0].text, /Account: me@b\.test/);
  assert.match(sent[0].text, /Network address: 9\.9\.9\.9/);
});
test("session alert: no secret, a wrong secret or no configured secret sends nothing", async () => {
  assert.equal((await post("", { user_id: ADMIN })).status, 401);
  assert.equal((await post("x".repeat(32), { user_id: ADMIN })).status, 401);
  delete process.env.SIGNIN_HOOK_SECRET;
  assert.equal((await post(SECRET, { user_id: ADMIN })).status, 503);
  assert.equal(sent.length, 0);
});
test("session alert: a non-admin user or a bad id sends nothing", async () => {
  assert.equal((await post(SECRET, { user_id: OTHER })).status, 200);
  assert.equal((await post(SECRET, { user_id: "nope" })).status, 400);
  assert.equal(sent.length, 0);
});

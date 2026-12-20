import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as alert from "../api/admin/signin-alert.js";

const ADMIN = "11111111-1111-4111-8111-111111111111";
let sent, amAdmin, limited;
beforeEach(() => {
  Object.assign(process.env, {
    SUPABASE_URL: "https://db.test", SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x", SUPABASE_SECRET_KEY: "sb_secret_x",
    RESEND_API_KEY: "re_x", EMAIL_FROM: "BOI <a@b.test>", SITE_URL: "https://site.test/",
  });
  sent = []; amAdmin = true; limited = false;
  console.error = () => {}; console.warn = () => {};
});

globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url);
  if (u.host === "api.resend.com") { sent.push(JSON.parse(init.body)); return Response.json({ id: "e1" }); }
  if (u.pathname === "/auth/v1/user") return init.headers.Authorization === "Bearer good" ? Response.json({ id: ADMIN, email: "me@b.test" }) : new Response("{}", { status: 401 });
  if (u.pathname.endsWith("/rpc/am_admin")) return Response.json(amAdmin);
  if (u.pathname.endsWith("/rpc/rate_hit")) return Response.json(!limited);
  if (u.pathname.endsWith("/admins")) return Response.json([{ user_id: ADMIN }]);
  throw new Error(`unexpected ${u.pathname}`);
};

const post = (token, body = { how: "code" }) =>
  alert.POST(new Request("https://site.test/api/admin/signin-alert", {
    method: "POST",
    headers: {
      "Content-Type": "application/json", "x-admin-token": token, "x-forwarded-for": "9.9.9.9",
      "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit Safari/605.1",
      "x-vercel-ip-city": "Port%20Harcourt", "x-vercel-ip-country": "NG",
    },
    body: JSON.stringify(body),
  }));

test("sign-in alert: a signed-in admin's sign-in emails the official inbox with device and place", async () => {
  const res = await post("good");
  assert.equal(res.status, 200);
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].to, ["boistnofficial@gmail.com"]);
  assert.match(sent[0].subject, /^Admin sign-in: new device/);
  assert.match(sent[0].text, /Device: iPhone\/iPad, Safari/);
  assert.match(sent[0].text, /Near: Port Harcourt, NG/);
  assert.match(sent[0].text, /Network address: 9\.9\.9\.9/);
});

test("sign-in alert: a remembered device is labelled as password only", async () => {
  await post("good", { how: "remembered" });
  assert.match(sent[0].subject, /^Admin sign-in \|/);
  assert.match(sent[0].text, /password only/);
});

test("sign-in alert: anyone who isn't a verified admin gets 401 and no email", async () => {
  assert.equal((await post("bad")).status, 401);
  assert.equal((await post("")).status, 401);
  amAdmin = false; // password only, code not passed
  assert.equal((await post("good")).status, 401);
  assert.equal(sent.length, 0);
});

test("sign-in alert: a flood is capped without an error", async () => {
  limited = true;
  assert.equal((await post("good")).status, 200);
  assert.equal(sent.length, 0);
});

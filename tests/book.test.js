import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as book from "../api/book.js";

let calls, saved, sent, limited, failDb, failMail, kit, photos;
beforeEach(() => {
  Object.assign(process.env, {
    SUPABASE_URL: "https://db.test", SUPABASE_SECRET_KEY: "sb_secret_x",
    RESEND_API_KEY: "re_x", EMAIL_FROM: "BOI <letters@b.test>", SITE_URL: "https://site.test/",
  });
  delete process.env.BOOKING_EMAIL;
  calls = []; saved = []; sent = []; limited = false; failDb = false; failMail = false;
  kit = [{ bio: "I write letters.", photo_credit: "SHOTS BY KELpro" }];
  photos = [{ path: "press/a.webp", full_path: "press/a-full.jpg", alt: "Seated portrait" }];
  console.error = () => {};
});

globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url);
  const body = init.body ? JSON.parse(init.body) : undefined;
  calls.push({ u, init, body });
  if (u.host === "api.resend.com") {
    if (failMail) return Response.json({ name: "x" }, { status: 500 });
    sent.push(body);
    return Response.json({ id: "e1" });
  }
  if (failDb) return Response.json({ message: "down" }, { status: 500 });
  const path = u.pathname.replace("/rest/v1/", "");
  if (path === "rpc/rate_hit") return Response.json(!limited);
  if (path === "booking_requests" && init.method === "POST") { saved.push(body); return new Response(null, { status: 201 }); }
  if (path === "press_kit") return Response.json(kit);
  if (path === "press_photos") return Response.json(photos);
  throw new Error(`unexpected ${init.method || "GET"} ${path}`);
};

const post = (fields, headers = {}) =>
  book.POST(new Request("https://site.test/api/book", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": "1.2.3.4", ...headers },
    body: typeof fields === "string" ? fields : JSON.stringify({ honeypot: "", ...fields }),
  }));

const show = { kind: "show", name: "Ada Obi", email: "Ada@Venue.com", show_date: "2027-03-01", city: "Lagos", venue: "Hard Rock", message: "We'd love you on our Friday night." };

test("a show request is saved and emailed to Stanley, with reply going to the sender", async () => {
  const res = await post(show);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true });
  assert.equal(saved.length, 1);
  assert.deepEqual(saved[0], {
    kind: "show", name: "Ada Obi", email: "ada@venue.com", message: "We'd love you on our Friday night.",
    show_date: "2027-03-01", city: "Lagos", venue: "Hard Rock",
  });
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].to, ["boistnofficial@gmail.com"]);
  assert.equal(sent[0].from, "BOI <letters@b.test>");
  assert.equal(sent[0].reply_to, "ada@venue.com");
  assert.equal(sent[0].subject, "Show request: Lagos, from Ada Obi");
  assert.match(sent[0].text, /Hard Rock/);
  assert.match(sent[0].html, /https:\/\/site\.test\/admin/);
});

test("BOOKING_EMAIL changes where requests go", async () => {
  process.env.BOOKING_EMAIL = "bookings@b.test";
  await post(show);
  assert.deepEqual(sent[0].to, ["bookings@b.test"]);
});

test("collaboration and press requests keep only their own fields", async () => {
  await post({ kind: "collab", name: "Tems", email: "t@x.com", work_url: "https://open.spotify.com/x", message: "Let's write.", city: "Abuja", outlet: "nope" });
  assert.deepEqual(saved[0], { kind: "collab", name: "Tems", email: "t@x.com", message: "Let's write.", work_url: "https://open.spotify.com/x" });
  assert.equal(sent[0].subject, "Collaboration request from Tems");
  await post({ kind: "press", name: "Joy", email: "j@x.com", outlet: "Pulse", deadline: "2027-01-10", message: "Interview?" });
  assert.deepEqual(saved[1], { kind: "press", name: "Joy", email: "j@x.com", message: "Interview?", outlet: "Pulse", deadline: "2027-01-10" });
  assert.equal(sent[1].subject, "Press request: Pulse, from Joy");
});

test("visitor text is escaped in the email and the subject stays on one line", async () => {
  await post({ ...show, name: "<b>Ada</b>\r\nBcc: x@y.z", message: "<script>alert(1)</script>\nline two" });
  assert.equal(saved[0].name, "<b>Ada</b> Bcc: x@y.z");
  assert.doesNotMatch(sent[0].subject, /[\r\n]/);
  assert.doesNotMatch(sent[0].html, /<script>|<b>Ada/);
  assert.match(sent[0].html, /&lt;script&gt;/);
  assert.match(sent[0].html, /line two/);
});

test("wrong or missing details are refused with the field to fix, and nothing is saved", async () => {
  for (const [fields, field] of [
    [{ ...show, email: "not-an-email" }, "email"],
    [{ ...show, name: "  " }, "name"],
    [{ ...show, message: "" }, "message"],
    [{ ...show, message: "x".repeat(3001) }, "message"],
    [{ ...show, kind: "merch" }, "kind"],
    [{ ...show, show_date: "tomorrow" }, "show_date"],
    [{ ...show, show_date: "2027-02-30" }, "show_date"],
    [{ kind: "collab", name: "T", email: "t@x.com", message: "m", work_url: "javascript:alert(1)" }, "work_url"],
    [{ kind: "collab", name: "T", email: "t@x.com", message: "m", work_url: "http://x.com" }, "work_url"],
  ]) {
    const res = await post(fields);
    assert.equal(res.status, 400, JSON.stringify(fields));
    assert.deepEqual(await res.json(), { error: "invalid", field });
  }
  assert.equal(saved.length, 0);
  assert.equal(sent.length, 0);
});

test("only JSON under 8 KB is accepted", async () => {
  assert.equal((await book.POST(new Request("https://site.test/api/book", { method: "POST", body: "a=b" }))).status, 415);
  assert.equal((await post("{not json")).status, 400);
  assert.equal((await post(JSON.stringify({ ...show, message: "x".repeat(9000) }))).status, 413);
  assert.equal(saved.length, 0);
});

test("a filled honeypot looks like success but saves and sends nothing", async () => {
  const res = await post({ ...show, honeypot: "http://spam" });
  assert.equal(res.status, 200);
  assert.equal(saved.length, 0);
  assert.equal(sent.length, 0);
});

test("too many requests get 429 before anything is saved", async () => {
  limited = true;
  const res = await post(show);
  assert.equal(res.status, 429);
  assert.equal(saved.length, 0);
  const keys = calls.filter((c) => c.u.pathname.endsWith("rate_hit")).map((c) => c.body.p_key);
  assert.ok(keys[0].startsWith("book:ip:") && !keys[0].includes("1.2.3.4"), "the IP is hashed");
  const asks = calls.filter((c) => c.u.pathname.endsWith("rate_hit")).map((c) => [c.body.p_max, c.body.p_seconds]);
  assert.deepEqual(asks[0], [4, 86400], "4 a day per visitor");
});

test("the request is kept even if the email fails, and the visitor still hears it was sent", async () => {
  failMail = true;
  const res = await post(show);
  assert.equal(res.status, 200);
  assert.equal(saved.length, 1);
});

test("a database failure answers 502 and sends no email", async () => {
  failDb = true;
  const res = await post(show);
  assert.equal(res.status, 502);
  assert.equal(sent.length, 0);
});

test("missing email settings answer 503 without saving", async () => {
  delete process.env.RESEND_API_KEY;
  assert.equal((await post(show)).status, 503);
  assert.equal(saved.length, 0);
});

test("GET gives the press kit with public picture links, sorted", async () => {
  const res = await book.GET();
  assert.equal(res.status, 200);
  assert.match(res.headers.get("cache-control"), /s-maxage=60/);
  assert.deepEqual(await res.json(), {
    bio: "I write letters.", credit: "SHOTS BY KELpro",
    photos: [{
      url: "https://db.test/storage/v1/object/public/media/press/a.webp",
      full: "https://db.test/storage/v1/object/public/media/press/a-full.jpg",
      alt: "Seated portrait",
    }],
  });
  const q = calls.find((c) => c.u.pathname.endsWith("press_photos")).u.search;
  assert.match(q, /order=sort\.asc/);
});

test("GET with nothing set up yet still answers, with empty values", async () => {
  kit = []; photos = [];
  assert.deepEqual(await (await book.GET()).json(), { bio: null, credit: null, photos: [] });
});

test("GET answers 502 when the database is down, so the page keeps its built-in kit", async () => {
  failDb = true;
  assert.equal((await book.GET()).status, 502);
});

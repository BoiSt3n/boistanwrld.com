// k6 load test for the public read pages. Run against a Vercel preview, never the live site:
//   k6 run -e BASE_URL=https://your-preview.vercel.app tests/load/pages.js
// A protected preview also needs -e BYPASS=<Vercel protection bypass secret>.
// It only sends GETs, but a preview may read the live database, so keep the numbers modest.
import http from "k6/http";
import { check, sleep } from "k6";

const BASE = (__ENV.BASE_URL || "").replace(/\/+$/, "");
if (!BASE || /^https?:\/\/((www\.)?boistanwrld\.com|boistanwrld\.vercel\.app)/i.test(BASE)) {
  throw new Error("Set BASE_URL to a preview deployment, not the live site.");
}

export const options = {
  stages: [
    { duration: "30s", target: 20 },
    { duration: "1m", target: 20 },
    { duration: "15s", target: 0 },
  ],
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<1000"],
  },
};

const headers = __ENV.BYPASS ? { "x-vercel-protection-bypass": __ENV.BYPASS } : {};

export default function () {
  for (const path of ["/", "/letters", "/music", "/api/letters"]) {
    const res = http.get(BASE + path, { headers, tags: { name: path } });
    check(res, { "status is 200": (r) => r.status === 200 });
    sleep(1);
  }
}

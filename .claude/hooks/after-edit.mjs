// PostToolUse hook:
//  - backend .ts edits  -> run the TypeScript check and report errors back to Claude
//  - Frontend edits     -> flag "vibe-coded" design patterns and dropped concepts in the NEW text only
// Exit code 2 sends stderr back to Claude so it can fix the issue. Exit 0 = all good.
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";

let input = {};
try {
  input = JSON.parse(readFileSync(0, "utf8") || "{}");
} catch {
  process.exit(0);
}

const projectDir = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const ti = input?.tool_input ?? {};
const filePath = String(ti.file_path ?? "").replace(/\\/g, "/");
if (!filePath) process.exit(0);

const problems = [];

// ---------- Backend: type check ----------
if (/(^|\/)backend\/(src|prisma)\/.*\.ts$/.test(filePath) || /(^|\/)backend\/prisma\.config\.ts$/.test(filePath)) {
  try {
    execSync("npm run check -w backend", { cwd: projectDir, stdio: "pipe", timeout: 110_000 });
  } catch (err) {
    const out = `${err.stdout ?? ""}${err.stderr ?? ""}`.split("\n").filter((l) => /error TS\d+/.test(l)).slice(0, 25);
    problems.push(
      "TypeScript check failed (npm run check -w backend):\n" + (out.length ? out.join("\n") : String(err.message).slice(0, 2000))
    );
  }
}

// ---------- Frontend: design-rule scan on the text that was just written ----------
if (/(^|\/)Frontend\/.*\.(css|html|js)$/i.test(filePath)) {
  const newText = [
    ti.new_string,
    ti.content,
    ...(Array.isArray(ti.edits) ? ti.edits.map((e) => e?.new_string) : []),
  ]
    .filter(Boolean)
    .join("\n");

  const isHtml = /\.html$/i.test(filePath);
  const checks = [
    { re: /background-clip\s*:\s*text/i, msg: "gradient headline text (background-clip: text)" },
    {
      re: /linear-gradient\([^;]*(purple|violet|indigo|#(8b5cf6|7c3aed|6366f1|a855f7|9333ea|4f46e5))/i,
      msg: "purple/indigo gradient: off-brand (palette is Charcoal, Burnt Gold, Off-White, Grey)",
    },
    { re: /border-radius\s*:\s*(9{3,}px|100vh|50px|100px)/i, msg: "pill-shaped radius: pill buttons are on the avoid list" },
    { re: /backdrop-filter\s*:/i, msg: "backdrop-filter: glass-like cards are on the avoid list" },
    { re: /lottie/i, msg: "Lottie animation: on the avoid list" },
    { re: /<meta[^>]+name=["']generator["']/i, msg: "generator meta tag: remove AI/tool generator tags before launch" },
    { re: /\b(merch|shop now|add to cart|checkout)\b/i, msg: "merch/sales wording: selling is out of scope until Stanley says otherwise" },
  ];
  if (isHtml) {
    checks.push({ re: /\p{Extended_Pictographic}/u, msg: "emoji in markup: emoji icons are on the avoid list" });
    // Visible wording only: ignore file names like js/worlds.js, css/worlds.css, data-world="…".
    checks.push({
      re: /\b(worlds?|universe)\b/i,
      msg: "'world/universe' framing: the worlds concept was dropped",
      clean: (l) => l.replace(/[\w./-]*worlds?\.(js|css|html)/gi, "").replace(/data-worlds?=["'][^"']*["']/gi, ""),
    });
  }

  const lines = newText.split("\n");
  for (const { re, msg, clean } of checks) {
    const hit = lines.findIndex((l) => re.test(clean ? clean(l) : l));
    if (hit !== -1) problems.push(`Design rule: ${msg}\n    > ${lines[hit].trim().slice(0, 160)}`);
  }
}

if (problems.length) {
  process.stderr.write(
    `Checks after editing ${filePath}:\n- ${problems.join("\n- ")}\n` +
      "Fix these, or if one is intentional, say so to Stanley and explain why.\n"
  );
  process.exit(2);
}
process.exit(0);

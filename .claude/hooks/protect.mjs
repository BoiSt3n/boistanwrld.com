// PreToolUse hook: blocks Claude from editing secrets, lock files and build output.
// Exit code 2 = block the edit and tell Claude why (stderr).
import { readFileSync } from "node:fs";

let input = {};
try {
  input = JSON.parse(readFileSync(0, "utf8") || "{}");
} catch {
  process.exit(0); // never block on a malformed payload
}

const filePath = String(input?.tool_input?.file_path ?? "").replace(/\\/g, "/");
if (!filePath) process.exit(0);

const rules = [
  {
    test: (p) => /(^|\/)\.env(\.[^/]*)?$/.test(p) && !/\.env\.example$/.test(p),
    why: "This is an environment file holding real secrets. Edit backend/.env.example instead and tell Stanley which values to set himself.",
  },
  {
    test: (p) => /(^|\/)package-lock\.json$/.test(p),
    why: "Lock files are managed by npm. Run npm install / npm uninstall instead of editing package-lock.json by hand.",
  },
  {
    test: (p) => /(^|\/)backend\/dist\//.test(p),
    why: "backend/dist is compiled output. Edit the source in backend/src or backend/prisma and rebuild.",
  },
  {
    test: (p) => /(^|\/)node_modules\//.test(p),
    why: "node_modules is installed code. Don't patch dependencies in place.",
  },
];

for (const rule of rules) {
  if (rule.test(filePath)) {
    process.stderr.write(`Blocked edit to ${filePath}: ${rule.why}\n`);
    process.exit(2);
  }
}

process.exit(0);

/**
 * BOI ST#N — Apply SQL Extras
 * Runs schema.sql against the database using the pg driver.
 * Usage: npx tsx prisma/apply-sql.ts
 */

import { readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { Pool } from "pg";
import "dotenv/config";

const __dirname = dirname(fileURLToPath(import.meta.url));

async function main() {
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
  const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;

  if (!connectionString) {
    console.error("❌ No DATABASE_URL or DIRECT_URL found in .env");
    process.exit(1);
  }

  console.log("🔌 Connecting to database...");
  const pool = new Pool({ connectionString });

  try {
    await pool.query("SELECT 1"); // test connection
    console.log("✅ Connected\n");

    const sqlPath = join(__dirname, "schema.sql");
    const sql = readFileSync(sqlPath, "utf8");

    // Split on statement boundaries and run each block
    // Filter out comment-only lines and empty blocks
    const statements = sql
      .split(/;\s*\n/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && !s.startsWith("--"));

    console.log(`📋 Running ${statements.length} SQL statements...\n`);

    let success = 0;
    let skipped = 0;

    for (const stmt of statements) {
      const preview = stmt.substring(0, 80).replace(/\n/g, " ");
      try {
        await pool.query(stmt);
        console.log(`  ✅ ${preview}...`);
        success++;
      } catch (err: any) {
        // Gracefully skip "already exists" errors
        if (
          err.code === "42710" || // duplicate_object
          err.code === "42P07" || // duplicate_table
          err.code === "42723" || // duplicate_function
          err.message?.includes("already exists")
        ) {
          console.log(`  ⏭️  SKIP (already exists): ${preview}...`);
          skipped++;
        } else {
          // Log but don't stop — some statements depend on tables existing
          console.warn(`  ⚠️  WARN: ${err.message?.split("\n")[0]}`);
          console.warn(`     → ${preview}...`);
          skipped++;
        }
      }
    }

    console.log(`\n✅ Done — ${success} applied, ${skipped} skipped`);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("❌ Fatal:", err.message);
  process.exit(1);
});

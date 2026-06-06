process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
import { readFileSync } from "fs";
import { Pool } from "pg";
import "dotenv/config";

const connectionString = process.env.DATABASE_URL;
const pool = new Pool({ connectionString, ssl: { rejectUnauthorized: false } });

// Custom SQL statement splitter that ignores semicolons inside $$ ... $$ blocks
function splitSql(sql: string): string[] {
  const statements: string[] = [];
  let currentStmt = "";
  let insideDollar = false;
  
  for (let i = 0; i < sql.length; i++) {
    const char = sql[i];
    
    // Check for $$ boundaries
    if (char === "$" && sql[i + 1] === "$") {
      insideDollar = !insideDollar;
      currentStmt += "$$";
      i++; // Skip next $
      continue;
    }
    
    // Semicolon outside of dollar-quoted string is a statement separator
    if (char === ";" && !insideDollar) {
      currentStmt = currentStmt.trim();
      if (currentStmt) {
        statements.push(currentStmt);
      }
      currentStmt = "";
      continue;
    }
    
    currentStmt += char;
  }
  
  // Push last statement if there is one
  currentStmt = currentStmt.trim();
  if (currentStmt) {
    statements.push(currentStmt);
  }
  
  return statements;
}

async function main() {
  const sql = readFileSync("prisma/schema.sql", "utf8");
  console.log("🔌 Connecting to database...");
  await pool.query("SELECT 1");
  console.log("✅ Connected. Parsing schema.sql...");
  
  // Remove comments from SQL to avoid false positive matches or issues
  const sqlClean = sql
    .split("\n")
    .map(line => {
      const trimLine = line.trim();
      if (trimLine.startsWith("--")) return "";
      return line;
    })
    .join("\n");

  const statements = splitSql(sqlClean);
  console.log(`📋 Running ${statements.length} SQL statements individually...\n`);

  let success = 0;
  let skipped = 0;

  for (const stmt of statements) {
    const preview = stmt.substring(0, 80).replace(/\n/g, " ").trim();
    process.stdout.write(`  ⏳ Running: ${preview}... `);
    try {
      await pool.query(stmt);
      process.stdout.write("✅\n");
      success++;
    } catch (err: any) {
      if (
        err.code === "42710" || // duplicate_object
        err.code === "42P07" || // duplicate_table
        err.code === "42723" || // duplicate_function
        err.message?.includes("already exists")
      ) {
        process.stdout.write(`⏭️  SKIP (already exists)\n`);
        skipped++;
      } else {
        process.stdout.write(`⚠️  WARN: ${err.message?.split("\n")[0]}\n`);
        skipped++;
      }
    }
  }

  console.log(`\n🎉 Done — ${success} applied, ${skipped} skipped`);
  await pool.end();
}

main().catch(console.error);

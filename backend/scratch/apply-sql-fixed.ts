process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
import { readFileSync } from "fs";
import { Pool } from "pg";
import "dotenv/config";

const connectionString = process.env.DATABASE_URL;
const pool = new Pool({ connectionString, ssl: { rejectUnauthorized: false } });

async function main() {
  const sql = readFileSync("prisma/schema.sql", "utf8");
  console.log("🔌 Connecting to database...");
  await pool.query("SELECT 1");
  console.log("✅ Connected. Executing schema.sql as a single query block...");
  
  try {
    await pool.query(sql);
    console.log("🎉 SUCCESS: schema.sql executed successfully!");
  } catch (err: any) {
    console.error("❌ ERROR executing schema.sql:", err.message);
  }
  
  await pool.end();
}

main().catch(console.error);

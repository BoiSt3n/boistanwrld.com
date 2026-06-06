import { Pool } from "pg";

const connectionString = "postgresql://postgres.cfyohhznphctubrqoqua:B0i_stan200@db.cfyohhznphctubrqoqua.supabase.co:5432/postgres?sslmode=require";
const pool = new Pool({ connectionString, ssl: { rejectUnauthorized: false } });

async function main() {
  const res = await pool.query("SELECT NOW()");
  console.log("Direct connection successful!", res.rows[0]);
  await pool.end();
}

main().catch(console.error);

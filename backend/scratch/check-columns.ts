import { Pool } from "pg";
import "dotenv/config";

const connectionString = process.env.DATABASE_URL;
const pool = new Pool({ connectionString, ssl: { rejectUnauthorized: false } });

async function main() {
  const res = await pool.query(`
    SELECT table_name, column_name, data_type
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name IN ('releases', 'songs')
    ORDER BY table_name, ordinal_position;
  `);
  console.log("Columns in releases and songs tables:");
  res.rows.forEach(row => {
    console.log(`Table: ${row.table_name} | Column: ${row.column_name} | Type: ${row.data_type}`);
  });
  await pool.end();
}

main().catch(console.error);

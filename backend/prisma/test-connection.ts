import "dotenv/config";
import { Pool } from "pg";

let PASSWORD = process.env.DB_PASSWORD ?? "";
let PROJECT_REF = process.env.PROJECT_REF ?? "";

const dbUrl = process.env.DATABASE_URL;
if (dbUrl) {
  try {
    const parsed = new URL(dbUrl);
    // e.g. postgresql://user:password@host:port/database
    if (parsed.username && parsed.username.includes(".")) {
      PROJECT_REF = parsed.username.split(".")[1] || PROJECT_REF;
    } else {
      PROJECT_REF = parsed.hostname.split(".")[0] || PROJECT_REF;
    }
    PASSWORD = parsed.password || PASSWORD;
  } catch {}
}

if (!PASSWORD || !PROJECT_REF) {
  throw new Error("Set DATABASE_URL (or DB_PASSWORD and PROJECT_REF) in backend/.env.");
}

const configs = [
  {
    label: "Pooler 6543 — user: postgres.PROJECT_REF",
    host: "aws-0-eu-west-1.pooler.supabase.com", port: 6543,
    user: `postgres.${PROJECT_REF}`, password: PASSWORD,
  },
  {
    label: "Pooler 6543 — user: postgres",
    host: "aws-0-eu-west-1.pooler.supabase.com", port: 6543,
    user: "postgres", password: PASSWORD,
  },
  {
    label: "Pooler 5432 — user: postgres.PROJECT_REF",
    host: "aws-0-eu-west-1.pooler.supabase.com", port: 5432,
    user: `postgres.${PROJECT_REF}`, password: PASSWORD,
  },
  {
    label: "Direct 5432 — user: postgres",
    host: `db.${PROJECT_REF}.supabase.co`, port: 5432,
    user: "postgres", password: PASSWORD,
  },
];

async function test() {
  for (const { label, host, port, user, password } of configs) {
    console.log(`\n🔌 ${label}`);
    const pool = new Pool({
      host, port, database: "postgres", user, password,
      ssl: { rejectUnauthorized: false },
      connectionTimeoutMillis: 8000,
    });
    try {
      const res = await pool.query("SELECT current_user, current_database()");
      const row = res.rows[0];
      console.log(`   ✅ SUCCESS! user=${row.current_user} db=${row.current_database}`);
    } catch (err: any) {
      console.log(`   ❌ ${err.message}`);
    } finally {
      await pool.end().catch(() => {});
    }
  }
  console.log("\n✅ Done.");
}

test();

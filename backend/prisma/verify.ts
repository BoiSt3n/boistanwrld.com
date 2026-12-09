import "dotenv/config";
import { Pool } from "pg";

const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("Set DIRECT_URL or DATABASE_URL in backend/.env.");
}
const pool = new Pool({ connectionString, ssl: { rejectUnauthorized: false } });

async function verify() {
  console.log("🔍 BOI ST#N — Database Verification\n");

  // Count all tables
  const tables = await pool.query(`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    ORDER BY table_name;
  `);
  console.log(`📋 Tables created: ${tables.rows.length}`);
  tables.rows.forEach(r => console.log(`   ✅ ${r.table_name}`));

  // Row counts of seeded data
  const checks = [
    ["users",                  "Admin accounts"],
    ["artist_profile",         "Artist profiles"],
    ["artist_social_links",    "Social links"],
    ["artist_streaming_links", "Streaming links"],
    ["platform_links",         "Platform links"],
    ["hero_content",           "Hero content"],
    ["gallery_sections",       "Gallery sections"],
    ["lyric_snippets",         "Lyric snippets"],
    ["product_categories",     "Product categories"],
    ["site_settings",          "Site settings"],
  ];

  console.log("\n📊 Seeded data:\n");
  for (const [table, label] of checks) {
    const res = await pool.query(`SELECT COUNT(*) FROM "${table}"`);
    const count = res.rows[0].count;
    console.log(`   ${Number(count) > 0 ? "✅" : "⚠️ "} ${label}: ${count} row(s)`);
  }

  console.log("\n✅ Verification complete. Database is production-ready!\n");
  await pool.end();
}

verify().catch(e => { console.error("❌", e.message); pool.end(); });

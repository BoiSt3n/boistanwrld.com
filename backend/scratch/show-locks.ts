process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
import { Pool } from "pg";
import "dotenv/config";

const connectionString = process.env.DATABASE_URL;
const pool = new Pool({ connectionString, ssl: { rejectUnauthorized: false } });

async function main() {
  console.log("🔍 Inspecting active PG sessions and locks...");
  
  const activity = await pool.query(`
    SELECT pid, state, age(clock_timestamp(), query_start) as age, query
    FROM pg_stat_activity
    WHERE query NOT LIKE '%pg_stat_activity%'
      AND state != 'idle'
    LIMIT 10;
  `);
  
  console.log("\n📊 Active sessions:");
  activity.rows.forEach(r => {
    console.log(`PID: ${r.pid} | State: ${r.state} | Age: ${r.age} | Query: ${r.query}`);
  });

  const locks = await pool.query(`
    SELECT blocked_locks.pid     AS blocked_pid,
           blocked_activity.query    AS blocked_statement,
           blocking_locks.pid    AS blocking_pid,
           blocking_activity.query   AS blocking_statement
    FROM  pg_catalog.pg_locks         blocked_locks
    JOIN pg_catalog.pg_stat_activity blocked_activity ON blocked_activity.pid = blocked_locks.pid
    JOIN pg_catalog.pg_locks         blocking_locks 
        ON blocking_locks.locktype = blocked_locks.locktype
        AND blocking_locks.database IS NOT DISTINCT FROM blocked_locks.database
        AND blocking_locks.relation IS NOT DISTINCT FROM blocked_locks.relation
        AND blocking_locks.page IS NOT DISTINCT FROM blocked_locks.page
        AND blocking_locks.tuple IS NOT DISTINCT FROM blocked_locks.tuple
        AND blocking_locks.virtualxid IS NOT DISTINCT FROM blocked_locks.virtualxid
        AND blocking_locks.transactionid IS NOT DISTINCT FROM blocked_locks.transactionid
        AND blocking_locks.classid IS NOT DISTINCT FROM blocked_locks.classid
        AND blocking_locks.objid IS NOT DISTINCT FROM blocked_locks.objid
        AND blocking_locks.objsubid IS NOT DISTINCT FROM blocked_locks.objsubid
        AND blocking_locks.pid != blocked_locks.pid
    JOIN pg_catalog.pg_stat_activity blocking_activity ON blocking_activity.pid = blocking_locks.pid
    WHERE NOT blocked_locks.granted;
  `);

  console.log("\n🔒 Blocked locks:");
  if (locks.rows.length === 0) {
    console.log("No blocked locks found.");
  } else {
    locks.rows.forEach(r => {
      console.log(`Blocked PID: ${r.blocked_pid} (${r.blocked_statement}) | Blocking PID: ${r.blocking_pid} (${r.blocking_statement})`);
    });
  }

  await pool.end();
}

main().catch(console.error);

import "dotenv/config";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import * as schema from "./schema";
import { backfillSystemRoles } from "../roles";

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const client = await pool.connect();
  try {
    await client.query("SELECT pg_advisory_lock(hashtext('mediflow_db_migrate'))");
    // Extensions must exist before the migration that creates trigram indexes.
    await client.query("create extension if not exists pg_trgm");
    await client.query('create extension if not exists "pgcrypto"');
    await migrate(drizzle(client), { migrationsFolder: "./drizzle" });
    console.log("✓ migrations applied");

    // Data step (idempotent): every tenant must have its system roles and permissions.
    const tenants = await backfillSystemRoles(drizzle(client, { schema }));
    console.log(`✓ system roles synced for ${tenants} tenant(s)`);
  } finally {
    await client.query("SELECT pg_advisory_unlock(hashtext('mediflow_db_migrate'))").catch(() => {});
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

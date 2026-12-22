/**
 * Idempotent FORCE ROW LEVEL SECURITY for every table that already has RLS enabled.
 * Includes tables with zero policies. Those stay deny-all for roles that do not bypass RLS.
 * Safe to re-run after pnpm db:migrate (handles renamed legacy tables and new migrations).
 */

import { config } from "dotenv";
import pg from "pg";
import { resolveEnvLocal } from "./repo-paths.mts";

const envLocal = resolveEnvLocal();
if (envLocal) {
  config({ path: envLocal });
}

const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
if (!url) {
  console.error(
    "Missing DATABASE_URL_UNPOOLED (or DATABASE_URL). Copy .env.example → .env.local and set Neon direct + pooler URLs.",
  );
  process.exit(1);
}

const client = new pg.Client({ connectionString: url });
await client.connect();

try {
  const { rows } = await client.query<{
    schemaname: string;
    tablename: string;
  }>(`
    SELECT n.nspname AS schemaname, c.relname AS tablename
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind = 'r'
      AND c.relrowsecurity = true
      AND n.nspname IN ('public', 'auth')
    ORDER BY n.nspname, c.relname
  `);

  if (rows.length === 0) {
    console.error(
      "No RLS-enabled tables found. Run pnpm db:migrate first, then retry.",
    );
    process.exit(1);
  }

  for (const { schemaname, tablename } of rows) {
    await client.query(
      `ALTER TABLE "${schemaname}"."${tablename}" FORCE ROW LEVEL SECURITY`,
    );
    console.log(`FORCE RLS: ${schemaname}.${tablename}`);
  }

  console.log(`Applied FORCE ROW LEVEL SECURITY on ${rows.length} table(s).`);
} finally {
  await client.end();
}

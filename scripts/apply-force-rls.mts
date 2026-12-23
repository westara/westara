/**
 * Idempotent FORCE ROW LEVEL SECURITY for every table that already has RLS enabled.
 * Includes tables with zero policies. Those stay deny-all for roles that do not bypass RLS.
 * Safe to re-run after pnpm db:migrate (handles renamed legacy tables and new migrations).
 */

import { config } from "dotenv";
import pg from "pg";
import { forceRlsOnEnabledTables } from "./force-rls-tables.mts";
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
  const forced = await forceRlsOnEnabledTables(client);
  if (forced.length === 0) {
    console.error(
      "No RLS-enabled tables found. Run pnpm db:migrate first, then retry.",
    );
    process.exit(1);
  }
  for (const table of forced) console.log(`FORCE RLS: ${table}`);

  console.log(`Applied FORCE ROW LEVEL SECURITY on ${forced.length} table(s).`);
} finally {
  await client.end();
}

/**
 * Bring a self-hosted database to the state the app expects.
 *
 *   node scripts/prepare-self-host-db.mjs      (inside the image, bundled)
 *
 * Waits for Postgres, then as the owner role: create or update captain_app,
 * run the Drizzle migrations, FORCE row-level security, grant table rights,
 * and check that captain_app cannot bypass row-level security. The same steps
 * as docs/self-hosting.md, in one process. Safe to run on every start.
 *
 * Reads DATABASE_URL_UNPOOLED (owner) and DATABASE_URL (captain_app).
 */

import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

import {
  applyCaptainAppRole,
  assertCaptainAppCannotBypassRls,
  assertRunsAsOwner,
} from "./captain-app-role-grants.mts";
import { forceRlsOnEnabledTables } from "./force-rls-tables.mts";
import { WESTARA_ROOT } from "./repo-paths.mts";
import {
  isPostgresNotReadyError,
  readSelfHostDbSettings,
} from "./self-host-db-env";

const MIGRATIONS_FOLDER = join(WESTARA_ROOT, "db/migrations");
const WAIT_FOR_POSTGRES_MS = 60_000;
/** Any fixed number: two containers starting at once take turns. */
const PREPARE_LOCK_ID = 7_283_003;

function log(message: string): void {
  console.log(`[prepare-db] ${message}`);
}

async function connectWhenReady(connectionString: string): Promise<pg.Client> {
  const deadline = Date.now() + WAIT_FOR_POSTGRES_MS;
  let announced = false;
  for (;;) {
    const client = new pg.Client({
      connectionString,
      connectionTimeoutMillis: 5_000,
    });
    // A failed connect can also emit `error`; the rejection below reports it.
    client.on("error", () => undefined);
    try {
      await client.connect();
      return client;
    } catch (error) {
      await client.end().catch(() => undefined);
      if (!isPostgresNotReadyError(error) || Date.now() >= deadline) {
        throw error;
      }
      if (!announced) log("Waiting for Postgres…");
      announced = true;
      await sleep(1_000);
    }
  }
}

async function prepare(ownerUrl: string, appPassword: string): Promise<void> {
  const client = await connectWhenReady(ownerUrl);
  try {
    await assertRunsAsOwner(client);
    await client.query("SELECT pg_advisory_lock($1)", [PREPARE_LOCK_ID]);

    // Before migrate, so migrations can GRANT to the role.
    await applyCaptainAppRole(client, appPassword);
    log("Running migrations…");
    await migrate(drizzle(client), { migrationsFolder: MIGRATIONS_FOLDER });

    const forced = await forceRlsOnEnabledTables(client);
    if (forced.length === 0) {
      throw new Error("No tables with row-level security after the migrations");
    }
    // Again, so the grants cover every table.
    await applyCaptainAppRole(client, appPassword);
    await assertCaptainAppCannotBypassRls(client);
    log(`Ready: row-level security forced on ${forced.length} tables.`);
  } finally {
    await client.end().catch(() => undefined);
  }
}

const settings = readSelfHostDbSettings(process.env);
if ("problem" in settings) {
  console.error(`[prepare-db] ${settings.problem}`);
  process.exit(1);
}

try {
  await prepare(settings.ownerUrl, settings.appPassword);
} catch (error) {
  console.error("[prepare-db] Failed:", error);
  process.exit(1);
}

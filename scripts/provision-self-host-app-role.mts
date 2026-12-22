/**
 * Self-hosted Postgres: create or update the captain_app runtime role.
 *
 *   pnpm db:provision-app-role
 *
 * Reads DATABASE_URL_UNPOOLED (owner role) and CAPTAIN_APP_PASSWORD from the
 * environment or the repo-root .env.local. Run it before the first migrate and
 * again after every migrate + force-rls. Re-running keeps the same password.
 * Fails if captain_app ends up able to bypass row-level security.
 */

import { existsSync } from "node:fs";
import { config } from "dotenv";
import pg from "pg";

import {
  applyCaptainAppRole,
  assertCaptainAppCannotBypassRls,
  assertRunsAsOwner,
} from "./captain-app-role-grants.mts";
import { captainAppPasswordProblem } from "./captain-app-role-password";
import { resolveEnvLocal } from "./repo-paths.mts";

const envPath = resolveEnvLocal();
if (envPath && existsSync(envPath)) {
  config({ path: envPath, quiet: true });
}

const connectionString = process.env.DATABASE_URL_UNPOOLED?.trim();
if (!connectionString) {
  console.error(
    "DATABASE_URL_UNPOOLED is not set. It must connect as the owner role, not captain_app.",
  );
  process.exit(1);
}

const password = process.env.CAPTAIN_APP_PASSWORD?.trim();
const problem = captainAppPasswordProblem(password);
if (problem || !password) {
  console.error(problem);
  process.exit(1);
}

const client = new pg.Client({ connectionString });
await client.connect();

try {
  await assertRunsAsOwner(client);
  await applyCaptainAppRole(client, password);
  await assertCaptainAppCannotBypassRls(client);
  console.log(
    "captain_app ready: LOGIN, no superuser, no BYPASSRLS, table grants applied.",
  );
  console.log(
    "Set DATABASE_URL to postgresql://captain_app:<CAPTAIN_APP_PASSWORD>@<host>:<port>/<db>",
  );
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await client.end();
}

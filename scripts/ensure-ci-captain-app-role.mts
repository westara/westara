/**
 * CI Postgres bootstrap for captain_app (runtime role matching production).
 *
 * Fresh GitHub Actions postgres has only the default superuser.
 * Migrations use DATABASE_URL_UNPOOLED (postgres) and do not grant table ACL
 * to captain_app (0002 documents grants as comments only). Production applies
 * grants via scripts/provision-captain-app-role.mts — CI must mirror that.
 * The role and grant SQL is shared with the self-host script
 * (scripts/captain-app-role-grants.mts).
 *
 * Run:
 *   1. Before migrate — so role exists for migrations that GRANT TO captain_app
 *   2. After migrate (+ force-rls) — GRANT ON ALL TABLES / sequences
 *
 * Must match workflow DATABASE_URL password:
 *   postgresql://captain_app:ci-captain-app-password@localhost:5432/...
 */

import pg from "pg";

import { applyCaptainAppRole } from "./captain-app-role-grants.mts";

/** Keep in sync with `.github/workflows/ci.yml` DATABASE_URL password. */
export const CI_CAPTAIN_APP_PASSWORD = "ci-captain-app-password";

const connectionString =
  process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
if (!connectionString) {
  console.error("Missing DATABASE_URL_UNPOOLED (or DATABASE_URL)");
  process.exit(1);
}

// The password above is public, so never set it on a database others can reach.
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
if (!LOCAL_HOSTS.has(new URL(connectionString).hostname)) {
  console.error(
    "This script is for a throwaway CI database on localhost. Use `pnpm db:provision-app-role` instead.",
  );
  process.exit(1);
}

const client = new pg.Client({ connectionString });
await client.connect();

try {
  await applyCaptainAppRole(client, CI_CAPTAIN_APP_PASSWORD);
  console.log(
    "captain_app role ensured for CI (role + table grants; migrate uses UNPOOLED)",
  );
} finally {
  await client.end();
}

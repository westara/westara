/**
 * Create or rotate the captain_app Neon role and print a pooler DATABASE_URL.
 *
 * Usage:
 *   pnpm exec tsx scripts/provision-captain-app-role.mts [--env path] [--dry-run]
 *   pnpm exec tsx scripts/provision-captain-app-role.mts --env .env.preview.local --sync-vercel preview-branch
 *   pnpm exec tsx scripts/provision-captain-app-role.mts --env .env.local --sync-vercel production
 */

import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { config } from "dotenv";
import pg from "pg";
import {
  CAPTAIN_APP_REVOKED_TABLES,
  CAPTAIN_APP_SELECT_ONLY_TABLES,
} from "./captain-app-revoked-tables.mts";
import { resolveEnvLocal } from "./repo-paths.mts";

const argv = process.argv.slice(2);
const dryRun = argv.includes("--dry-run");
const syncFlagIndex = argv.indexOf("--sync-vercel");
const syncTarget = syncFlagIndex >= 0 ? argv[syncFlagIndex + 1] : undefined;
const quiet = argv.includes("--quiet") || Boolean(syncTarget);
const PREVIEW_BRANCH =
  process.env.VERCEL_GIT_COMMIT_REF?.trim() ||
  process.env.PREVIEW_BRANCH?.trim() ||
  "main";
const envFlagIndex = argv.indexOf("--env");
const envFile =
  envFlagIndex >= 0
    ? argv[envFlagIndex + 1]
    : process.env.ENV_FILE?.trim() || undefined;
const envPath = envFile ? resolve(process.cwd(), envFile) : resolveEnvLocal();
if (envPath && existsSync(envPath)) {
  config({ path: envPath, override: true });
}

const ownerUrl = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
if (!ownerUrl) {
  console.error("Missing DATABASE_URL_UNPOOLED (or DATABASE_URL)");
  process.exit(1);
}

/** Hex only — avoids URL/env escaping issues in Vercel + Neon pooler strings. */
const password = randomBytes(24).toString("hex");

function buildCaptainAppPoolerUrl(
  ownerConnection: string,
  nextPassword: string,
): string {
  const url = new URL(ownerConnection);
  url.username = "captain_app";
  url.password = nextPassword;
  if (!url.hostname.includes("-pooler")) {
    url.hostname = url.hostname.replace(/^(ep-[^.]+)\.c-/, "$1-pooler.c-");
  }
  return url.toString();
}

const captainAppUrl = buildCaptainAppPoolerUrl(ownerUrl, password);

const client = new pg.Client({ connectionString: ownerUrl });
await client.connect();

try {
  if (dryRun) {
    console.log("[dry-run] Would create/rotate captain_app and apply grants");
    console.log(`[dry-run] DATABASE_URL=${captainAppUrl}`);
    process.exit(0);
  }

  const escapedPassword = password.replace(/'/g, "''");
  const roleExists = await client.query(
    "SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'captain_app'",
  );

  await client.query("BEGIN");
  if (roleExists.rowCount === 0) {
    await client.query(
      `CREATE ROLE captain_app LOGIN PASSWORD '${escapedPassword}'`,
    );
  } else {
    await client.query(`ALTER ROLE captain_app PASSWORD '${escapedPassword}'`);
  }
  await client.query("CREATE SCHEMA IF NOT EXISTS captain");
  await client.query(`
    CREATE OR REPLACE FUNCTION captain.uid() RETURNS uuid
      LANGUAGE sql STABLE SECURITY DEFINER
      SET search_path = ''
      AS $$ SELECT NULLIF(current_setting('app.current_user_id', true), '')::uuid $$
  `);
  await client.query(
    "GRANT USAGE ON SCHEMA public, auth, captain TO captain_app",
  );
  await client.query("GRANT EXECUTE ON FUNCTION captain.uid() TO captain_app");
  await client.query(`
    CREATE OR REPLACE FUNCTION captain.household_ids_for_user() RETURNS SETOF uuid
      LANGUAGE sql STABLE SECURITY DEFINER
      SET search_path = ''
      AS $$
        SELECT id FROM public.households WHERE owner_id = captain.uid()
        UNION
        SELECT household_id FROM public.household_members WHERE user_id = captain.uid()
      $$
  `);
  await client.query(`
    CREATE OR REPLACE FUNCTION captain.household_admin_ids() RETURNS SETOF uuid
      LANGUAGE sql STABLE SECURITY DEFINER
      SET search_path = ''
      AS $$
        SELECT id FROM public.households WHERE owner_id = captain.uid()
        UNION
        SELECT household_id FROM public.household_members
        WHERE user_id = captain.uid() AND role IN ('owner', 'admin')
      $$
  `);
  await client.query(
    "REVOKE ALL ON FUNCTION captain.household_ids_for_user() FROM PUBLIC",
  );
  await client.query(
    "REVOKE ALL ON FUNCTION captain.household_admin_ids() FROM PUBLIC",
  );
  await client.query(
    "GRANT EXECUTE ON FUNCTION captain.household_ids_for_user() TO captain_app",
  );
  await client.query(
    "GRANT EXECUTE ON FUNCTION captain.household_admin_ids() TO captain_app",
  );
  await client.query(
    "GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO captain_app",
  );
  await client.query(
    "GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO captain_app",
  );
  await client.query(
    `ALTER DEFAULT PRIVILEGES IN SCHEMA public
     GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO captain_app`,
  );
  await client.query(
    `ALTER DEFAULT PRIVILEGES IN SCHEMA public
     GRANT USAGE, SELECT ON SEQUENCES TO captain_app`,
  );
  for (const table of CAPTAIN_APP_REVOKED_TABLES) {
    await client.query(`REVOKE ALL ON TABLE "${table}" FROM captain_app`);
  }
  for (const table of CAPTAIN_APP_SELECT_ONLY_TABLES) {
    await client.query(
      `REVOKE INSERT, UPDATE, DELETE ON TABLE "${table}" FROM captain_app`,
    );
    await client.query(
      `DO $$
      DECLARE
        seq regclass;
      BEGIN
        seq := pg_get_serial_sequence('public.${table}', 'id')::regclass;
        IF seq IS NOT NULL THEN
          EXECUTE format('REVOKE ALL ON SEQUENCE %s FROM captain_app', seq);
        END IF;
      END $$;`,
    );
  }
  await client.query("COMMIT");

  const probe = new pg.Client({ connectionString: captainAppUrl });
  await probe.connect();
  await probe.query("SELECT 1");
  await probe.end();

  console.log("captain_app role ready");
  if (!quiet) {
    console.log(`DATABASE_URL=${captainAppUrl}`);
  }

  if (syncTarget) {
    const targets: Array<{
      label: string;
      args: string[];
      stdin?: string;
    }> = [];
    // `env add --force` avoids interactive disambiguation when branch + shared
    // preview variables share the same name (redeploys use shared preview env).
    if (
      syncTarget === "preview" ||
      syncTarget === "preview-branch" ||
      syncTarget === "all"
    ) {
      targets.push({
        label: "preview (shared)",
        args: ["env", "add", "DATABASE_URL", "preview", "--force", "--yes"],
        stdin: captainAppUrl,
      });
    }
    if (syncTarget === "preview-branch") {
      targets.push({
        label: `preview (${PREVIEW_BRANCH})`,
        args: [
          "env",
          "add",
          "DATABASE_URL",
          "preview",
          PREVIEW_BRANCH,
          "--force",
          "--yes",
        ],
        stdin: captainAppUrl,
      });
    }
    if (syncTarget === "production" || syncTarget === "all") {
      targets.push({
        label: "production",
        args: ["env", "add", "DATABASE_URL", "production", "--force", "--yes"],
        stdin: captainAppUrl,
      });
    }
    if (targets.length === 0) {
      console.error(
        `Unknown --sync-vercel target "${syncTarget}" (use preview-branch | production | all)`,
      );
      process.exit(1);
    }
    if (captainAppUrl.length < 32) {
      console.error("Refusing to sync: captain_app DATABASE_URL looks invalid");
      process.exit(1);
    }

    for (const target of targets) {
      const result = spawnSync("vercel", target.args, {
        stdio: target.stdin ? ["pipe", "inherit", "inherit"] : "inherit",
        input: target.stdin,
        env: process.env,
      });
      if (result.status !== 0) {
        console.error(`vercel ${target.label} DATABASE_URL update failed`);
        process.exit(result.status ?? 1);
      }
      console.log(`Synced DATABASE_URL to Vercel ${target.label}`);
    }
    console.log(
      "Trigger a git-connected deploy (git push) so preview picks up branch DATABASE_URL — vercel redeploy does not.",
    );
  }
} catch (error) {
  await client.query("ROLLBACK").catch(() => undefined);
  throw error;
} finally {
  await client.end();
}

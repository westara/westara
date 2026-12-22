/**
 * Shared captain_app role setup for plain Postgres (CI and self-hosted).
 *
 * Creates or updates the runtime role (LOGIN, NOSUPERUSER, NOBYPASSRLS),
 * then grants what the app needs and revokes service-only tables. Run it as
 * the migration owner: once before migrate (so GRANT TO captain_app in
 * migrations works) and again after migrate + force-rls (table grants).
 * Neon production uses scripts/provision-captain-app-role.mts instead.
 */

import type pg from "pg";
import {
  CAPTAIN_APP_REVOKED_TABLES,
  CAPTAIN_APP_SELECT_ONLY_TABLES,
} from "./captain-app-revoked-tables.mts";
import { isSqlSafeCaptainAppPassword } from "./captain-app-role-password";

async function schemaExists(client: pg.Client, name: string): Promise<boolean> {
  const res = await client.query(
    `SELECT 1 FROM pg_namespace WHERE nspname = $1`,
    [name],
  );
  return (res.rowCount ?? 0) > 0;
}

async function tableExists(client: pg.Client, name: string): Promise<boolean> {
  const res = await client.query(
    `SELECT 1
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = $1 AND c.relkind = 'r'`,
    [name],
  );
  return (res.rowCount ?? 0) > 0;
}

async function functionExists(
  client: pg.Client,
  schema: string,
  name: string,
  argTypes: string,
): Promise<boolean> {
  const res = await client.query(
    `SELECT 1
       FROM pg_proc p
       JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = $1
        AND p.proname = $2
        AND pg_get_function_identity_arguments(p.oid) = $3`,
    [schema, name, argTypes],
  );
  return (res.rowCount ?? 0) > 0;
}

/** Refuse to run as captain_app itself: it must not grant to or alter itself. */
export async function assertRunsAsOwner(client: pg.Client): Promise<void> {
  const res = await client.query<{ current_user: string }>(
    "SELECT current_user",
  );
  if (res.rows[0]?.current_user === "captain_app") {
    throw new Error(
      "Connected as captain_app. Run this with the owner role (DATABASE_URL_UNPOOLED), not the app role.",
    );
  }
}

/**
 * Create or update captain_app and apply grants in one transaction.
 * The password is validated (no quotes or `$`) before it reaches SQL.
 */
export async function applyCaptainAppRole(
  client: pg.Client,
  password: string,
): Promise<void> {
  if (!isSqlSafeCaptainAppPassword(password)) {
    throw new Error(
      "captain_app password may only contain letters, digits and _ . ~ -",
    );
  }

  await client.query("BEGIN");
  try {
    await client.query(`
      DO $$ BEGIN
        CREATE ROLE captain_app LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD '${password}';
      EXCEPTION WHEN duplicate_object THEN
        ALTER ROLE captain_app WITH LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD '${password}';
      END $$;
    `);

    // Schema USAGE — public always; auth/captain after their migrations create them.
    await client.query("GRANT USAGE ON SCHEMA public TO captain_app");
    if (await schemaExists(client, "auth")) {
      await client.query("GRANT USAGE ON SCHEMA auth TO captain_app");
    }
    if (await schemaExists(client, "captain")) {
      await client.query("GRANT USAGE ON SCHEMA captain TO captain_app");
    }

    // Table + sequence grants (no-op when public is empty, before first migrate).
    await client.query(
      "GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO captain_app",
    );
    await client.query(
      "GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO captain_app",
    );

    // Future tables created by the migration owner (postgres / neondb_owner).
    await client.query(`
      ALTER DEFAULT PRIVILEGES IN SCHEMA public
      GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO captain_app
    `);
    await client.query(`
      ALTER DEFAULT PRIVILEGES IN SCHEMA public
      GRANT USAGE, SELECT ON SEQUENCES TO captain_app
    `);

    // Function EXECUTE — created by migrations; grant when present.
    if (await functionExists(client, "auth", "uid", "")) {
      await client.query("GRANT EXECUTE ON FUNCTION auth.uid() TO captain_app");
    }
    if (await functionExists(client, "captain", "uid", "")) {
      await client.query(
        "GRANT EXECUTE ON FUNCTION captain.uid() TO captain_app",
      );
    }
    if (await functionExists(client, "captain", "household_ids_for_user", "")) {
      await client.query(
        "GRANT EXECUTE ON FUNCTION captain.household_ids_for_user() TO captain_app",
      );
    }
    if (await functionExists(client, "captain", "household_admin_ids", "")) {
      await client.query(
        "GRANT EXECUTE ON FUNCTION captain.household_admin_ids() TO captain_app",
      );
    }

    // Service-only tables: captain_app must not touch (same list as provision).
    for (const table of CAPTAIN_APP_REVOKED_TABLES) {
      if (await tableExists(client, table)) {
        await client.query(`REVOKE ALL ON TABLE "${table}" FROM captain_app`);
      }
    }
    // SELECT only. The blanket grant above restores 0185 writes; take them back.
    // captain_app does not insert, so the identity sequence goes too.
    for (const table of CAPTAIN_APP_SELECT_ONLY_TABLES) {
      if (!(await tableExists(client, table))) continue;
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
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  }
}

/** Fails when captain_app could bypass row-level security. */
export async function assertCaptainAppCannotBypassRls(
  client: pg.Client,
): Promise<void> {
  const res = await client.query<{
    rolsuper: boolean;
    rolbypassrls: boolean;
  }>(
    "SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = 'captain_app'",
  );
  const row = res.rows[0];
  if (!row) throw new Error("captain_app role is missing after setup");
  if (row.rolsuper || row.rolbypassrls) {
    throw new Error(
      "captain_app is a superuser or has BYPASSRLS — row-level security would not apply",
    );
  }
}

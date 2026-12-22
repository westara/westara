import "server-only";

import pg from "pg";

import { wrapPgPoolConnect } from "./pg-client-serialize";
import {
  assertPreviewConnectionStringNotProduction,
  assertPreviewDatabaseNotProduction,
} from "./preview-database-guard-shared";

const REQUIRED_TABLES = [
  "household_billing",
  "household_members",
  "household_invites",
  "billing_stripe_events",
  "billing_btcpay_events",
  "billing_btcpay_invoices",
  "user_instruments",
] as const;

export type SchemaHealth = {
  ok: boolean;
  missingTables: string[];
  captainUidOk: boolean;
};

const PROBE_USER_ID = "00000000-0000-0000-0000-000000000001";

/** Verify dual-deploy schema objects exist and tenant session works. */
export async function probeSchemaHealth(
  databaseUrl: string,
): Promise<SchemaHealth> {
  assertPreviewDatabaseNotProduction();
  assertPreviewConnectionStringNotProduction(databaseUrl);
  const pool = wrapPgPoolConnect(
    new pg.Pool({ connectionString: databaseUrl, max: 1 }),
  );
  const client = await pool.connect();
  try {
    const tableResult = await client.query<{
      name: string;
      reg: string | null;
    }>(
      `SELECT t.name,
              to_regclass('public.' || t.name)::text AS reg
       FROM unnest($1::text[]) AS t(name)`,
      [REQUIRED_TABLES],
    );

    const missingTables = tableResult.rows
      .filter((row) => row.reg == null)
      .map((row) => row.name);

    await client.query("BEGIN");
    try {
      await client.query(`SELECT set_config('app.current_user_id', $1, true)`, [
        PROBE_USER_ID,
      ]);
      const uidResult = await client.query<{ uid: string | null }>(
        "SELECT captain.uid()::text AS uid",
      );
      const captainUidOk = uidResult.rows[0]?.uid === PROBE_USER_ID;
      return {
        ok: missingTables.length === 0 && captainUidOk,
        missingTables,
        captainUidOk,
      };
    } finally {
      await client.query("ROLLBACK");
    }
  } finally {
    client.release();
    await pool.end();
  }
}

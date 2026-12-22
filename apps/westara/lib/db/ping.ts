import { neon } from "@neondatabase/serverless";
import pg from "pg";

import { isLocalPostgres } from "./connection";
import {
  assertPreviewConnectionStringNotProduction,
  assertPreviewDatabaseNotProduction,
} from "./preview-database-guard-shared";

export async function pingDatabase(connectionString: string): Promise<void> {
  assertPreviewDatabaseNotProduction();
  assertPreviewConnectionStringNotProduction(connectionString);
  if (isLocalPostgres(connectionString)) {
    const pool = new pg.Pool({ connectionString });
    try {
      await pool.query("SELECT 1");
    } finally {
      await pool.end();
    }
    return;
  }

  const sql = neon(connectionString);
  await sql`SELECT 1`;
}

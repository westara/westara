import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { config as loadEnv } from "dotenv";
import pg from "pg";

import { isLocalPostgres } from "@/lib/db/connection";

import { assertE2eDatabaseSafe } from "@/lib/db/e2e-database-guard-shared";

const E2E_SYMBOL_PREFIX = "E2E";

async function purgeE2eCaptainArtifacts() {
  const envLocal = resolve(process.cwd(), ".env.local");
  if (existsSync(envLocal)) {
    loadEnv({ path: envLocal, quiet: true });
  }

  assertE2eDatabaseSafe(process.env);

  const connectionString =
    process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
  if (!connectionString) return;

  const email = process.env.E2E_CAPTAIN_EMAIL ?? "captain@example.com";
  const likePattern = `${E2E_SYMBOL_PREFIX}%`;

  if (isLocalPostgres(connectionString)) {
    const pool = new pg.Pool({
      connectionString,
      connectionTimeoutMillis: 5_000,
      query_timeout: 10_000,
    });
    try {
      const users = await pool.query<{ id: string }>(
        "SELECT id FROM users WHERE email = $1 LIMIT 1",
        [email],
      );
      const userId = users.rows[0]?.id;
      if (!userId) return;

      await pool.query(
        "DELETE FROM transactions WHERE user_id = $1 AND symbol LIKE $2",
        [userId, likePattern],
      );
      await pool.query(
        "DELETE FROM holdings WHERE user_id = $1 AND symbol LIKE $2",
        [userId, likePattern],
      );
      await pool.query(
        "DELETE FROM user_instruments WHERE user_id = $1 AND symbol LIKE $2",
        [userId, likePattern],
      );
    } finally {
      await pool.end();
    }
    return;
  }

  const { neon } = await import("@neondatabase/serverless");
  const sql = neon(connectionString);

  const users = await sql`
    SELECT id FROM users WHERE email = ${email} LIMIT 1
  `;
  const userId = (users[0] as { id: string } | undefined)?.id;
  if (!userId) return;

  await sql`
    DELETE FROM transactions
    WHERE user_id = ${userId} AND symbol LIKE ${likePattern}
  `;
  await sql`
    DELETE FROM holdings
    WHERE user_id = ${userId} AND symbol LIKE ${likePattern}
  `;
  await sql`
    DELETE FROM user_instruments
    WHERE user_id = ${userId} AND symbol LIKE ${likePattern}
  `;
}

export default async function globalSetup() {
  await purgeE2eCaptainArtifacts();
}

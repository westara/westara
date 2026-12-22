import { readFileSync } from "node:fs";
import path from "node:path";

import type { APIRequestContext } from "@playwright/test";
import pg from "pg";

import { parseBudgetSnapshotJson } from "@/lib/captain/budget/budget-snapshot-shared";

import { E2E_CAPTAIN_EMAIL } from "./auth";

const SNAPSHOT_PATH = path.join(
  process.cwd(),
  "fixtures/budget-demo-snapshot.json",
);

export async function captainHasBudgetDataRequest(
  request: APIRequestContext,
): Promise<boolean> {
  const response = await request.get("/api/budget/entries");
  if (!response.ok()) return false;
  const body = (await response.json()) as { rows?: unknown[] };
  return (body.rows?.length ?? 0) > 0;
}

async function resolveE2eUserId(
  connectionString: string,
  email: string,
): Promise<string | null> {
  const pool = new pg.Pool({ connectionString });
  try {
    const { rows } = await pool.query<{ id: string }>(
      "SELECT id FROM users WHERE email = $1 LIMIT 1",
      [email],
    );
    return rows[0]?.id ?? null;
  } finally {
    await pool.end();
  }
}

async function restoreBudgetSnapshotForUser(
  userId: string,
  connectionString: string,
): Promise<void> {
  const snapshot = parseBudgetSnapshotJson(readFileSync(SNAPSHOT_PATH, "utf8"));
  const pool = new pg.Pool({ connectionString });
  try {
    await pool.query(`SELECT set_config('app.current_user_id', $1, true)`, [
      userId,
    ]);

    const years = snapshot.rows.map((row) => row.year);
    const minYear = Math.min(...years);
    const maxYear = Math.max(...years);
    await pool.query(
      `DELETE FROM budget_entries
       WHERE user_id = $1 AND year >= $2 AND year <= $3`,
      [userId, minYear, maxYear],
    );

    for (const row of snapshot.rows) {
      await pool.query(
        `INSERT INTO budget_entries (
          user_id, year, month, category, flow, entry_kind, recurrence, planned, actual, notes, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, now())
        ON CONFLICT (user_id, year, month, category, entry_kind, recurrence, flow) DO UPDATE SET
          planned = EXCLUDED.planned,
          actual = EXCLUDED.actual,
          notes = EXCLUDED.notes,
          updated_at = now()`,
        [
          userId,
          row.year,
          row.month,
          row.category,
          row.flow,
          row.entryKind,
          row.recurrence || "",
          row.planned,
          row.actual,
          row.notes,
        ],
      );
    }
  } finally {
    await pool.end();
  }
}

/**
 * Restores the committed budget demo snapshot when the E2E captain has no rows.
 * Idempotent — safe on every global-auth run (local Neon or CI Postgres).
 */
export async function seedBudgetFixtureIfNeeded(
  request: APIRequestContext,
): Promise<void> {
  if (await captainHasBudgetDataRequest(request)) return;

  const connectionString =
    process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is required for E2E budget seed");
  }

  const userId = await resolveE2eUserId(connectionString, E2E_CAPTAIN_EMAIL);
  if (!userId) {
    throw new Error(
      "E2E captain must be registered before seedBudgetFixtureIfNeeded",
    );
  }

  await restoreBudgetSnapshotForUser(userId, connectionString);

  if (!(await captainHasBudgetDataRequest(request))) {
    throw new Error(
      "Budget snapshot restore finished but GET /api/budget/entries is still empty",
    );
  }
}

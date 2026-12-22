import "server-only";

import pg from "pg";

import journal from "../../db/migrations/meta/_journal.json";
import { resolveDirectDatabaseUrl } from "./direct-database-url-shared";
import {
  assertPreviewConnectionStringNotProduction,
  assertPreviewDatabaseNotProduction,
} from "./preview-database-guard-shared";

export type MigrationStatus = {
  expected: number;
  applied: number;
  /** Journal entries not yet applied (expected − applied when expected > applied). */
  pending: number;
  /** Applied rows beyond journal (orphans / double inserts when applied > expected). */
  extra: number;
  latestTag: string | null;
  latestAppliedAt: string | null;
  /** True only when applied count exactly matches the Drizzle journal. */
  ok: boolean;
};

type JournalFile = {
  entries: { tag: string }[];
};

const JOURNAL = journal as JournalFile;

function expectedMigrationCount(): number {
  return JOURNAL.entries.length;
}

function latestExpectedTag(): string | null {
  const last = JOURNAL.entries.at(-1);
  return last?.tag ?? null;
}

/** Pure count math — unit-tested; health/ops treat only exact match as ok. */
export function computeMigrationParity(
  expected: number,
  applied: number,
): Pick<MigrationStatus, "pending" | "extra" | "ok"> {
  const pending = Math.max(0, expected - applied);
  const extra = Math.max(0, applied - expected);
  return {
    pending,
    extra,
    ok: pending === 0 && extra === 0,
  };
}

/** Compare Drizzle journal vs applied rows in drizzle.__drizzle_migrations. */
export async function getMigrationStatus(
  databaseUrl?: string,
): Promise<MigrationStatus> {
  const expected = expectedMigrationCount();
  const latestTag = latestExpectedTag();
  const url = databaseUrl?.trim() || resolveDirectDatabaseUrl(process.env);

  if (!url) {
    return {
      expected,
      applied: 0,
      ...computeMigrationParity(expected, 0),
      latestTag,
      latestAppliedAt: null,
    };
  }

  assertPreviewDatabaseNotProduction();
  assertPreviewConnectionStringNotProduction(url);
  const pool = new pg.Pool({ connectionString: url, max: 1 });
  try {
    const countResult = await pool.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM drizzle.__drizzle_migrations`,
    );
    const applied = Number(countResult.rows[0]?.count ?? 0);

    const latestResult = await pool.query<{ created_at: string }>(
      `SELECT created_at::text FROM drizzle.__drizzle_migrations ORDER BY created_at DESC LIMIT 1`,
    );
    const latestAppliedAt = latestResult.rows[0]?.created_at ?? null;

    return {
      expected,
      applied,
      ...computeMigrationParity(expected, applied),
      latestTag,
      latestAppliedAt,
    };
  } catch {
    return {
      expected,
      applied: 0,
      ...computeMigrationParity(expected, 0),
      latestTag,
      latestAppliedAt: null,
    };
  } finally {
    await pool.end();
  }
}

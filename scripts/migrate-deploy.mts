/**
 * Idempotent Drizzle migrations for Vercel builds and manual deploy runs.
 *
 * - Requires a direct host: DIRECT_URL, else DATABASE_URL_UNPOOLED.
 * - Local/CI may fall back to DATABASE_URL when both direct names are missing.
 * - On Vercel a missing direct URL fails the build (no pooler migrate).
 * - Skips when SKIP_DB_MIGRATE=true or when no migration URL is configured.
 * - On Vercel (VERCEL=1), runs automatically before `next build`.
 * - On Vercel Preview, exits before connecting when the host matches `PROD_DATABASE_HOST`.
 * - After a successful run, prints one summary line (count and journal tag).
 */

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { config } from "dotenv";
import pg from "pg";

import { resolveMigrationDatabaseUrl } from "../apps/westara/lib/db/direct-database-url-shared";
import { assertPreviewDatabaseNotProduction } from "../apps/westara/lib/db/preview-database-guard-shared";
import {
  formatMigrateDeploySummaryLine,
  formatMigrateReadFailure,
  type MigrateJournalEntry,
  planMigrateDeploySummary,
} from "./migrate-deploy-summary";
import { REPO_ROOT, resolveEnvLocal } from "./repo-paths.mts";

/** Missing schema or table means drizzle will create it and apply the journal. */
const MISSING_MIGRATION_RELATION = new Set(["42P01", "3F000"]);

const envLocal = resolveEnvLocal();
if (envLocal) {
  config({ path: envLocal });
}

try {
  assertPreviewDatabaseNotProduction(process.env);
} catch (error) {
  const message =
    error instanceof Error ? error.message : "Preview database guard failed";
  console.error(`[migrate-deploy] ${message}`);
  process.exit(1);
}

function skip(message: string): never {
  console.log(`[migrate-deploy] ${message}`);
  process.exit(0);
}

function loadJournal(): MigrateJournalEntry[] {
  const raw = JSON.parse(
    readFileSync(
      join(REPO_ROOT, "apps/westara/db/migrations/meta/_journal.json"),
      "utf8",
    ),
  ) as { entries?: MigrateJournalEntry[] };
  return Array.isArray(raw.entries) ? raw.entries : [];
}

function errorCode(error: unknown): string {
  if (typeof error === "object" && error !== null && "code" in error) {
    return String((error as { code: unknown }).code);
  }
  return "";
}

/**
 * Latest drizzle.__drizzle_migrations.created_at, or null when nothing is applied.
 * Failure text is not printed: pg errors can carry a host.
 */
async function readLastMigrationCreatedAt(
  connectionString: string,
): Promise<number | null> {
  const client = new pg.Client({ connectionString });
  client.on("error", () => undefined);
  try {
    await client.connect();
    const result = await client.query<{ created_at: string | null }>(
      `SELECT created_at::text AS created_at
         FROM drizzle.__drizzle_migrations
        ORDER BY created_at DESC
        LIMIT 1`,
    );
    const raw = result.rows[0]?.created_at;
    if (raw == null || raw === "") return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
  } catch (error) {
    if (MISSING_MIGRATION_RELATION.has(errorCode(error))) return null;
    console.error(formatMigrateReadFailure(error));
    process.exit(1);
  } finally {
    await client.end().catch(() => undefined);
  }
}

if (
  process.env.SKIP_DB_MIGRATE === "true" ||
  process.env.SKIP_DB_MIGRATE === "1"
) {
  skip("SKIP_DB_MIGRATE set — skipping");
}

const migration = resolveMigrationDatabaseUrl(process.env);
const onVercel = Boolean(process.env.VERCEL);
if (!migration) {
  if (onVercel) {
    console.error(
      "[migrate-deploy] DIRECT_URL / DATABASE_URL_UNPOOLED unset on Vercel — failing build",
    );
    process.exit(1);
  }
  skip("DIRECT_URL / DATABASE_URL_UNPOOLED unset — skipping migrations");
}

const force =
  process.env.AUTO_MIGRATE === "true" || process.env.AUTO_MIGRATE === "1";
if (!onVercel && !force) {
  skip(
    "Not on Vercel and AUTO_MIGRATE unset — skipping (use pnpm db:migrate locally)",
  );
}

console.log(
  `[migrate-deploy] Applying Drizzle migrations (${onVercel ? "vercel" : "manual"}, ${migration.source})…`,
);

const lastCreatedAt = await readLastMigrationCreatedAt(migration.url);
const journal = loadJournal();

const result = spawnSync("pnpm", ["exec", "drizzle-kit", "migrate"], {
  stdio: "inherit",
  env: process.env,
});

if ((result.status ?? 1) !== 0) {
  console.error("[migrate-deploy] Migration failed");
  process.exit(result.status ?? 1);
}

const { applied, latestTag } = planMigrateDeploySummary(journal, lastCreatedAt);
console.log(formatMigrateDeploySummaryLine(applied, latestTag));

import "server-only";

import { desc } from "drizzle-orm";

import { priceCacheHealthStaleMinutes } from "@/lib/captain/pricing/price-refresh-schedule-shared";
import { withOwnerDb } from "@/lib/db";
import {
  databaseRoleFromUrl,
  diagnoseDatabaseUrlEnv,
  normalizeDatabaseUrl,
} from "@/lib/db/connection-string-shared";
import { priceCache } from "@/lib/db/domain-schema";
import { probeSchemaHealth } from "@/lib/db/health-probes";
import { getMigrationStatus } from "@/lib/db/migration-status";
import { pingDatabase } from "@/lib/db/ping";
import { timestampToMs } from "@/lib/ops/database-health-shared";
import type { OpsHealthStatus } from "@/lib/ops/platform-health-shared";

/**
 * Runtime DB health slice shared by Cockpit Database tile and `/ops/neon`.
 * Single probe path so status/detail cannot drift between surfaces.
 *
 * `envOk` is **DATABASE_URL shape/role only** (not full production env checklist).
 * Full env errors still feed overall Cockpit health via `checkProductionEnv` in platform-health.
 */
export type DatabaseHealthSlice = {
  dbOk: boolean;
  db: OpsHealthStatus;
  migrationsOk: boolean;
  schemaOk: boolean;
  envOk: boolean;
  databaseRole: string | null;
  priceCacheAgeMinutes: number | null;
  priceCacheStale: boolean;
};

export async function loadDatabaseHealthSlice(): Promise<DatabaseHealthSlice> {
  const dbDiag = diagnoseDatabaseUrlEnv(process.env.DATABASE_URL);
  const envOk = dbDiag.ok;
  const databaseUrl = normalizeDatabaseUrl(process.env.DATABASE_URL);
  const databaseRole = databaseRoleFromUrl(databaseUrl);

  let dbOk = false;
  let priceCacheAgeMinutes: number | null = null;

  if (databaseUrl) {
    try {
      await pingDatabase(databaseUrl);
      dbOk = true;
    } catch {
      dbOk = false;
    }

    // Price-cache age is independent of connectivity — never flip dbOk on query failure.
    if (dbOk) {
      try {
        const [row] = await withOwnerDb((db) =>
          db
            .select({ fetchedAt: priceCache.fetchedAt })
            .from(priceCache)
            .orderBy(desc(priceCache.fetchedAt))
            .limit(1),
        );
        const ts = timestampToMs(row?.fetchedAt);
        if (ts != null) {
          priceCacheAgeMinutes = Math.round((Date.now() - ts) / 60_000);
        }
      } catch {
        priceCacheAgeMinutes = null;
      }
    }
  }

  const [migrations, schema] = await Promise.all([
    getMigrationStatus().catch(() => ({ ok: false as boolean })),
    databaseUrl
      ? probeSchemaHealth(databaseUrl).catch(() => ({ ok: false as boolean }))
      : Promise.resolve({ ok: false as boolean }),
  ]);

  const priceCacheStale =
    priceCacheAgeMinutes != null &&
    priceCacheAgeMinutes > priceCacheHealthStaleMinutes();

  return {
    dbOk,
    db: dbOk ? "ok" : "error",
    migrationsOk: migrations.ok,
    schemaOk: schema.ok,
    envOk,
    databaseRole,
    priceCacheAgeMinutes,
    priceCacheStale,
  };
}

import "server-only";

import { and, count, eq, gte, like } from "drizzle-orm";

import { BANK_CSV_IMPORT_HASH_PREFIX } from "@/lib/captain/ai/bank-csv-types-shared";
import { withOwnerDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { budgetTransactions, importJobs } from "@/lib/db/domain-schema";
import { logger } from "@/lib/logger";
import { isExcludedFromRealMetrics } from "@/lib/ops/fixture-tenant-shared";
import {
  buildImportStatsSnapshot,
  clampImportStatsWindowDays,
  DEFAULT_IMPORT_STATS_WINDOW_DAYS,
  emptyImportStatsSnapshot,
  type OpsImportStatsSnapshot,
} from "@/lib/ops/import-stats-shared";

/**
 * Cross-tenant import health for Ops.
 * Owner DB (FORCE RLS bypass). Fixture / e2e example.com tenants excluded.
 * Never returns filenames, emails, or money amounts.
 */
export async function getOpsImportStats(options?: {
  windowDays?: number;
  now?: Date;
}): Promise<OpsImportStatsSnapshot> {
  const windowDays = clampImportStatsWindowDays(
    options?.windowDays ?? DEFAULT_IMPORT_STATS_WINDOW_DAYS,
  );
  const now = options?.now ?? new Date();
  const windowStart = new Date(now);
  windowStart.setUTCDate(windowStart.getUTCDate() - windowDays);

  try {
    return await withOwnerDb(async (db) => {
      const jobRows = await db
        .select({
          status: importJobs.status,
          userId: importJobs.userId,
          email: users.email,
          rowsImported: importJobs.rowsImported,
          startedAt: importJobs.startedAt,
          completedAt: importJobs.completedAt,
        })
        .from(importJobs)
        .innerJoin(users, eq(importJobs.userId, users.id))
        .where(gte(importJobs.createdAt, windowStart));

      const realJobs = jobRows.filter(
        (row) =>
          !isExcludedFromRealMetrics(row.email, {
            includeSharedE2eCaptain: true,
          }),
      );

      const byStatusMap = new Map<string, number>();
      const importerIds = new Set<string>();
      let portfolioRowsImported = 0;
      const durationMsSamples: number[] = [];

      for (const row of realJobs) {
        byStatusMap.set(row.status, (byStatusMap.get(row.status) ?? 0) + 1);
        importerIds.add(row.userId);
        if (row.status === "completed") {
          portfolioRowsImported += Number(row.rowsImported ?? 0);
          if (row.startedAt && row.completedAt) {
            const ms =
              new Date(row.completedAt).getTime() -
              new Date(row.startedAt).getTime();
            if (Number.isFinite(ms) && ms >= 0 && ms < 86_400_000) {
              durationMsSamples.push(ms);
            }
          }
        }
      }

      // Bank *file* activity only (CSV/CAMT). Exclude Open Banking AIS hashes.
      const bankRows = await db
        .select({
          userId: budgetTransactions.userId,
          email: users.email,
          lines: count(),
        })
        .from(budgetTransactions)
        .innerJoin(users, eq(budgetTransactions.userId, users.id))
        .where(
          and(
            gte(budgetTransactions.createdAt, windowStart),
            like(
              budgetTransactions.importHash,
              `${BANK_CSV_IMPORT_HASH_PREFIX}%`,
            ),
          ),
        )
        .groupBy(budgetTransactions.userId, users.email);

      let bankImporters = 0;
      let bankImportedLines = 0;
      for (const row of bankRows) {
        if (
          isExcludedFromRealMetrics(row.email, {
            includeSharedE2eCaptain: true,
          })
        ) {
          continue;
        }
        bankImporters += 1;
        bankImportedLines += Number(row.lines ?? 0);
      }

      return buildImportStatsSnapshot({
        asOf: now.toISOString(),
        windowDays,
        windowStart: windowStart.toISOString(),
        byStatus: [...byStatusMap.entries()].map(([status, count]) => ({
          status,
          count,
        })),
        portfolioImporters: importerIds.size,
        portfolioRowsImported,
        durationMsSamples,
        bankImporters,
        bankImportedLines,
      });
    });
  } catch (error) {
    logger.error("ops.import_stats.failed", {
      error: error instanceof Error ? error.message : String(error),
    });
    return emptyImportStatsSnapshot(windowDays, now);
  }
}

/** Lightweight existence check used by attention builders in tests. */
export function importStatsHasTerminalJobs(
  snap: OpsImportStatsSnapshot,
): boolean {
  return snap.portfolioCompleted + snap.portfolioFailed > 0;
}

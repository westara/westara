import "server-only";

import { and, gte } from "drizzle-orm";
import {
  type AumSeriesPoint,
  type AumSeriesRange,
  mergeAumSeriesByDate,
} from "@/lib/captain/reports/aum-series-shared";
import { parseAumSnapshotBreakdown } from "@/lib/captain/reports/aum-snapshot-breakdown-shared";
import { aumSnapshots } from "@/lib/db/domain-schema";
import {
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

function num(value: string | number | null | undefined): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function rangeStartDate(range: AumSeriesRange): string | null {
  if (range === "all") return null;
  const d = new Date();
  if (range === "30d") d.setDate(d.getDate() - 30);
  else if (range === "90d") d.setDate(d.getDate() - 90);
  else d.setFullYear(d.getFullYear() - 1);
  return d.toISOString().slice(0, 10);
}

export async function getAumSeries(
  actorUserId: string,
  range: AumSeriesRange = "90d",
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<AumSeriesPoint[]> {
  const start = rangeStartDate(range);
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return [];

  const rows = await withHouseholdLedgerDb(scope, async (db) => {
    const conditions = [
      ledgerUserIdPredicate(aumSnapshots.userId, scope.filterUserIds),
    ];
    if (start) {
      conditions.push(gte(aumSnapshots.snapshotDate, start));
    }

    return db
      .select({
        snapshotDate: aumSnapshots.snapshotDate,
        totalAum: aumSnapshots.totalAum,
        dayChange: aumSnapshots.dayChange,
        dayChangePct: aumSnapshots.dayChangePct,
        btcWeight: aumSnapshots.btcWeight,
        totalCost: aumSnapshots.totalCost,
        breakdown: aumSnapshots.breakdown,
      })
      .from(aumSnapshots)
      .where(and(...conditions));
  });

  const points = rows.map((row) => {
    const breakdown = parseAumSnapshotBreakdown(row.breakdown);
    return {
      date: String(row.snapshotDate),
      totalAum: num(row.totalAum) ?? 0,
      dayChange: num(row.dayChange),
      dayChangePct: num(row.dayChangePct),
      cashAum: breakdown?.cashAum ?? null,
      investedAum: breakdown?.investedAum ?? null,
      statementAum: breakdown?.statementAum ?? null,
      btcWeight: num(row.btcWeight),
      totalCost: num(row.totalCost),
    };
  });
  return mergeAumSeriesByDate(points);
}

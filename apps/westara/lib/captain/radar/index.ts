import "server-only";

import { and, desc, eq, sql } from "drizzle-orm";
import { accountTypeAccentColor } from "@/lib/captain/accounts/accounts-settings-shared";
import { getUserInstrumentsBySymbols } from "@/lib/captain/pricing/instruments";
import { countPriceHistoryDays } from "@/lib/captain/pricing/price-history-service";
import { detectMinerFlip } from "@/lib/captain/radar/miner-flip-shared";
import type {
  MomentumSignalKind,
  RadarPageData,
  RadarScanRow,
} from "@/lib/captain/radar/radar-shared";
import {
  isRadarEquityHolding,
  RADAR_MOMENTUM_MIN_HISTORY_DAYS,
} from "@/lib/captain/radar/radar-shared";
import { withUserDb } from "@/lib/db";
import { accounts, holdings, momentumSignals } from "@/lib/db/domain-schema";

export { radarRowsToCsv } from "@/lib/captain/core/csv-export";
export type {
  MomentumSignalKind,
  RadarPageData,
  RadarScanMeta,
  RadarScanRow,
} from "@/lib/captain/radar/radar-shared";

function num(value: string | number | null | undefined): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function inferSignal(
  score: number | null,
  explicit: string | null,
): MomentumSignalKind | null {
  if (explicit === "strong" || explicit === "neutral" || explicit === "weak") {
    return explicit;
  }
  if (score == null) return null;
  if (score >= 70) return "strong";
  if (score >= 40) return "neutral";
  return "weak";
}

export async function getRadarFleetScan(
  userId: string,
): Promise<RadarPageData> {
  // Performance: avoid eager price materialization on radar load.
  // Use persisted holdings values + separate price cache lookups.
  return withUserDb(userId, async (db) => {
    const raw = await db
      .select({
        id: holdings.id,
        symbol: holdings.symbol,
        name: holdings.name,
        accountId: holdings.accountId,
        accountName: accounts.name,
        accountColor: accounts.color,
        accountType: accounts.accountType,
        assetClass: holdings.assetClass,
        marketValue: holdings.marketValue,
        weightPct: holdings.weightPct,
        holdingScore: holdings.momentumScore,
        holdingSignal: holdings.momentumSignal,
        rsi14: momentumSignals.rsi14,
        macd: momentumSignals.macd,
        macdSignal: momentumSignals.macdSignal,
        macdHistogram: momentumSignals.macdHistogram,
        strength52w: momentumSignals.strength52w,
        compositeScore: momentumSignals.compositeScore,
        signal: momentumSignals.signal,
        computedAt: momentumSignals.computedAt,
      })
      .from(holdings)
      .innerJoin(accounts, eq(holdings.accountId, accounts.id))
      .leftJoin(
        momentumSignals,
        and(
          eq(momentumSignals.userId, userId),
          eq(momentumSignals.symbol, holdings.symbol),
          eq(momentumSignals.assetClass, holdings.assetClass),
        ),
      )
      .where(eq(holdings.userId, userId))
      .orderBy(
        desc(
          sql`coalesce(${momentumSignals.compositeScore}, ${holdings.momentumScore}, 0)`,
        ),
        desc(holdings.marketValue),
      );

    const scannable = raw.filter((r) =>
      isRadarEquityHolding({
        symbol: r.symbol,
        assetClass: r.assetClass,
        accountType: r.accountType,
      }),
    );

    if (!scannable.length) {
      return buildRadarPageData([], []);
    }

    const accountMap = new Map<
      string,
      {
        id: string;
        name: string;
        color: string | null;
        accountType?: string | null;
      }
    >();

    const uniqueInstruments = [
      ...new Map(
        scannable.map((r) => [
          `${r.symbol}:${r.assetClass}`,
          { symbol: r.symbol, assetClass: r.assetClass },
        ]),
      ).values(),
    ];

    const userInstruments = await getUserInstrumentsBySymbols(
      db,
      userId,
      uniqueInstruments.map((row) => row.symbol),
    );

    const historyDaysByKey = new Map<string, number>();
    await Promise.all(
      uniqueInstruments.map(async ({ symbol, assetClass }) => {
        const days = await countPriceHistoryDays({
          symbol,
          assetClass,
          pricingTicker: userInstruments.get(symbol)?.pricingTicker ?? null,
        });
        historyDaysByKey.set(`${symbol}:${assetClass}`, days);
      }),
    );

    const rows: RadarScanRow[] = scannable.map((r) => {
      accountMap.set(r.accountId, {
        id: r.accountId,
        name: r.accountName,
        color: accountTypeAccentColor(r.accountType),
        accountType: r.accountType,
      });

      const score = num(r.compositeScore) ?? num(r.holdingScore);
      const historyDays =
        historyDaysByKey.get(`${r.symbol}:${r.assetClass}`) ?? 0;
      const needsHistory = historyDays < RADAR_MOMENTUM_MIN_HISTORY_DAYS;

      return {
        id: r.id,
        symbol: r.symbol,
        name: r.name,
        accountId: r.accountId,
        accountName: r.accountName,
        accountColor: accountTypeAccentColor(r.accountType),
        accountType: r.accountType,
        assetClass: r.assetClass,
        marketValue: num(r.marketValue),
        weightPct: num(r.weightPct),
        compositeScore: score,
        rsi14: num(r.rsi14),
        macd: num(r.macd),
        macdSignal: num(r.macdSignal),
        macdHistogram: num(r.macdHistogram),
        strength52w: num(r.strength52w),
        signal: inferSignal(score, r.signal ?? r.holdingSignal),
        computedAt: r.computedAt?.toISOString() ?? null,
        historyDays,
        needsHistory,
      };
    });

    const totalAum = rows.reduce((s, r) => s + (r.marketValue ?? 0), 0);
    const rowsWithWeight = rows.map((row) => ({
      ...row,
      weightPct:
        row.weightPct ??
        (totalAum > 0 && row.marketValue != null
          ? (row.marketValue / totalAum) * 100
          : null),
    }));

    return buildRadarPageData(rowsWithWeight, [...accountMap.values()]);
  });
}

function applyMinerFlips(rows: RadarScanRow[]): RadarScanRow[] {
  const btcRow = rows.find(
    (r) =>
      r.symbol.toUpperCase() === "BTC" ||
      r.symbol.toUpperCase() === "BITCOIN" ||
      r.symbol.toUpperCase() === "XBT",
  );
  const btcScore = btcRow?.compositeScore ?? null;

  return rows.map((row) => ({
    ...row,
    minerFlip: detectMinerFlip(row.symbol, row.compositeScore, btcScore),
  }));
}

function buildRadarPageData(
  rows: RadarScanRow[],
  accounts: {
    id: string;
    name: string;
    color: string | null;
    accountType?: string | null;
  }[],
): RadarPageData {
  const annotated = applyMinerFlips(rows);
  const scored = annotated.filter(
    (r) => r.compositeScore != null && !r.needsHistory,
  );
  const pendingCount = annotated.filter(
    (r) => r.compositeScore == null || r.needsHistory,
  ).length;
  const strongCount = annotated.filter((r) => r.signal === "strong").length;
  const neutralCount = annotated.filter((r) => r.signal === "neutral").length;
  const weakCount = annotated.filter((r) => r.signal === "weak").length;
  const avgScore =
    scored.length > 0
      ? scored.reduce((s, r) => s + (r.compositeScore ?? 0), 0) / scored.length
      : null;

  const lastScanAt =
    annotated
      .map((r) => r.computedAt)
      .filter((d): d is string => d != null)
      .sort()
      .at(-1) ?? null;

  const totalAum = annotated.reduce((s, r) => s + (r.marketValue ?? 0), 0);

  return {
    rows: [...annotated].sort(
      (a, b) => (b.compositeScore ?? 0) - (a.compositeScore ?? 0),
    ),
    accounts,
    meta: {
      hasFleetData: annotated.length > 0,
      lastScanAt,
      totalAum,
      scannedCount: annotated.length,
      scoredCount: scored.length,
      pendingCount,
      strongCount,
      neutralCount,
      weakCount,
      avgScore,
    },
  };
}

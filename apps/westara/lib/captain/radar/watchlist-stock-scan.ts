import "server-only";

import { and, desc, eq, inArray } from "drizzle-orm";

import type {
  CaptainVerdict,
  StockIntelligenceResult,
} from "@/lib/captain/ai/ai-intelligence-shared";
import { withUserDb } from "@/lib/db";
import { watchlistStockScans } from "@/lib/db/domain-schema";

const VERDICTS = new Set<CaptainVerdict>([
  "strong_buy",
  "buy",
  "hold",
  "sell",
  "strong_sell",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/** Best-effort parse of stored JSON into StockIntelligenceResult. */
export function parseStoredStockIntelligenceResult(
  value: unknown,
  fallbackSymbol: string,
): StockIntelligenceResult | null {
  if (!isRecord(value)) return null;
  const symbol =
    typeof value.symbol === "string" && value.symbol.trim()
      ? value.symbol.trim().toUpperCase()
      : fallbackSymbol.trim().toUpperCase();
  const verdict = value.verdict;
  if (typeof verdict !== "string" || !VERDICTS.has(verdict as CaptainVerdict)) {
    return null;
  }
  if (typeof value.headline !== "string") return null;
  if (typeof value.summaryMarkdown !== "string") return null;

  const asStringArray = (v: unknown): string[] =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];

  const num = (v: unknown, fallback = 0): number => {
    const n = typeof v === "number" ? v : Number(v);
    return Number.isFinite(n) ? n : fallback;
  };

  const sim = value.simulateTradeType;
  const simulateTradeType =
    sim === "buy" || sim === "sell" || sim === "hold" ? sim : "hold";

  return {
    symbol,
    verdict: verdict as CaptainVerdict,
    confidencePct: num(value.confidencePct),
    headline: value.headline,
    summaryMarkdown: value.summaryMarkdown,
    keyReasons: asStringArray(value.keyReasons),
    risks: asStringArray(value.risks),
    riskRewardRatio:
      typeof value.riskRewardRatio === "string" ? value.riskRewardRatio : "—",
    suggestedPositionPct: num(value.suggestedPositionPct),
    sentimentScore: num(value.sentimentScore),
    crowdPsychology:
      typeof value.crowdPsychology === "string" ? value.crowdPsychology : "",
    momentumSummary:
      typeof value.momentumSummary === "string" ? value.momentumSummary : "",
    macroOverlay:
      typeof value.macroOverlay === "string" ? value.macroOverlay : "",
    simulateTradeType,
    modelId: typeof value.modelId === "string" ? value.modelId : "unknown",
    source: value.source === "local" ? "local" : "grok",
  };
}

export async function upsertWatchlistStockScans(
  userId: string,
  results: StockIntelligenceResult[],
  scannedAt = new Date(),
): Promise<void> {
  if (results.length === 0) return;

  await withUserDb(userId, async (db) => {
    for (const result of results) {
      const symbol = result.symbol.trim().toUpperCase();
      if (!symbol) continue;
      await db
        .insert(watchlistStockScans)
        .values({
          userId,
          symbol,
          result,
          modelId: result.modelId,
          source: result.source,
          scannedAt,
        })
        .onConflictDoUpdate({
          target: [watchlistStockScans.userId, watchlistStockScans.symbol],
          set: {
            result,
            modelId: result.modelId,
            source: result.source,
            scannedAt,
          },
        });
    }
  });
}

export type WatchlistStockScanRow = {
  symbol: string;
  scannedAt: string;
  result: StockIntelligenceResult;
};

export async function getWatchlistStockScansForSymbols(
  userId: string,
  symbols: string[],
): Promise<Map<string, WatchlistStockScanRow>> {
  const upper = [
    ...new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean)),
  ];
  const map = new Map<string, WatchlistStockScanRow>();
  if (upper.length === 0) return map;

  const rows = await withUserDb(userId, async (db) =>
    db
      .select({
        symbol: watchlistStockScans.symbol,
        scannedAt: watchlistStockScans.scannedAt,
        result: watchlistStockScans.result,
      })
      .from(watchlistStockScans)
      .where(
        and(
          eq(watchlistStockScans.userId, userId),
          inArray(watchlistStockScans.symbol, upper),
        ),
      ),
  );

  for (const row of rows) {
    const parsed = parseStoredStockIntelligenceResult(row.result, row.symbol);
    if (!parsed) continue;
    map.set(row.symbol.toUpperCase(), {
      symbol: row.symbol.toUpperCase(),
      scannedAt: row.scannedAt.toISOString(),
      result: parsed,
    });
  }

  return map;
}

/** Newest saved analyses first, for the stock report on Berichte. */
export async function getRecentWatchlistStockScans(
  userId: string,
  limit = 5,
): Promise<StockIntelligenceResult[]> {
  const rows = await withUserDb(userId, async (db) =>
    db
      .select({
        symbol: watchlistStockScans.symbol,
        result: watchlistStockScans.result,
      })
      .from(watchlistStockScans)
      .where(eq(watchlistStockScans.userId, userId))
      .orderBy(desc(watchlistStockScans.scannedAt))
      .limit(limit),
  );
  return rows.flatMap(
    (row) => parseStoredStockIntelligenceResult(row.result, row.symbol) ?? [],
  );
}

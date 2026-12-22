import "server-only";

import { and, eq, sql } from "drizzle-orm";
import { getUserInstrumentsBySymbols } from "@/lib/captain/pricing/instruments";
import { seedPriceHistoryForSymbols } from "@/lib/captain/pricing/price-history-service";
import {
  dropPreBreakPriceHistory,
  priceHistoryStorageSymbol,
} from "@/lib/captain/pricing/price-lookup-shared";
import { resolvePricingCredentials } from "@/lib/captain/pricing/pricing-credentials";
import { getMomentumWeights } from "@/lib/captain/profile/user-settings";

import {
  computeMomentumFromCloses,
  DEFAULT_MOMENTUM_WEIGHTS,
  type MomentumWeights,
} from "@/lib/captain/radar/momentum-indicators";
import { isRadarEquityHolding } from "@/lib/captain/radar/radar-shared";
import { getWatchlistRows } from "@/lib/captain/radar/watchlist";
import { withServiceDb, withUserDb } from "@/lib/db";
import {
  accounts,
  type assetClassEnum,
  holdings,
  momentumSignals,
  priceHistory,
} from "@/lib/db/domain-schema";

function num(value: string | number | null | undefined): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function dec(value: number, scale = 2): string {
  return value.toFixed(scale);
}

export type MomentumComputeResult = {
  userId: string;
  symbolsProcessed: number;
  symbolsComputed: number;
  symbolsSkipped: number;
  historySeeded: number;
  computedAt: string;
};

export type MomentumComputeOptions = {
  /** Skip all history backfill (cron — rely on price refresh bars). */
  skipHistorySeed?: boolean;
  /** Cap AV/CG backfill per run (manual scan). */
  maxHistorySeeds?: number;
  /** Skip Alpha Vantage stock backfill (cron-safe). */
  skipStockAv?: boolean;
};

async function loadCloseSeries(instrument: {
  symbol: string;
  assetClass: string;
  pricingTicker?: string | null;
}): Promise<number[]> {
  const stored = priceHistoryStorageSymbol(instrument);
  return withServiceDb(async (db) => {
    const rows = await db
      .select({ close: priceHistory.close })
      .from(priceHistory)
      .where(
        and(
          eq(priceHistory.symbol, stored),
          sql`${priceHistory.assetClass} = ${instrument.assetClass}`,
        ),
      )
      .orderBy(priceHistory.priceDate);

    return dropPreBreakPriceHistory(
      rows
        .map((r) => ({ close: num(r.close) ?? 0 }))
        .filter((bar) => bar.close > 0),
      { assetClass: instrument.assetClass },
    ).map((bar) => bar.close);
  });
}

type AssetClass = (typeof assetClassEnum.enumValues)[number];

export async function buildMomentumSeedInstruments(userId: string) {
  const [positions, watchlist] = await Promise.all([
    withUserDb(userId, (db) =>
      db
        .select({
          symbol: holdings.symbol,
          assetClass: holdings.assetClass,
          accountType: accounts.accountType,
        })
        .from(holdings)
        .innerJoin(accounts, eq(holdings.accountId, accounts.id))
        .where(eq(holdings.userId, userId)),
    ),
    getWatchlistRows(userId),
  ]);

  const symbolEntries: Array<{ symbol: string; assetClass: AssetClass }> = [
    ...positions
      .filter((p) =>
        isRadarEquityHolding({
          symbol: p.symbol,
          assetClass: p.assetClass,
          accountType: p.accountType,
        }),
      )
      .map((p) => ({
        symbol: p.symbol,
        assetClass: p.assetClass as AssetClass,
      })),
    ...watchlist
      .filter((w) => isRadarEquityHolding(w))
      .map((w) => ({
        symbol: w.symbol,
        assetClass: w.assetClass as AssetClass,
      })),
  ];

  const uniqueSymbols = [
    ...new Map(
      symbolEntries.map((p) => [`${p.symbol}:${p.assetClass}`, p]),
    ).values(),
  ];

  const userInstruments = await withUserDb(userId, (db) =>
    getUserInstrumentsBySymbols(db, userId, [
      ...new Set(symbolEntries.map((entry) => entry.symbol)),
    ]),
  );

  return uniqueSymbols.map((entry) => ({
    symbol: entry.symbol,
    assetClass: entry.assetClass,
    pricingTicker: userInstruments.get(entry.symbol)?.pricingTicker ?? null,
  }));
}

export async function computeMomentumForUser(
  userId: string,
  options?: MomentumComputeOptions,
): Promise<MomentumComputeResult> {
  const weights: MomentumWeights =
    (await getMomentumWeights(userId)) ?? DEFAULT_MOMENTUM_WEIGHTS;
  const creds = await resolvePricingCredentials(userId);

  const seedInstruments = await buildMomentumSeedInstruments(userId);
  const uniqueSymbols = seedInstruments.map((entry) => ({
    symbol: entry.symbol,
    assetClass: entry.assetClass,
  }));

  const seedResult = options?.skipHistorySeed
    ? { seeded: 0, skipped: 0, failed: 0 }
    : await seedPriceHistoryForSymbols(seedInstruments, {
        maxSeeds: options?.maxHistorySeeds,
        skipStockAv: options?.skipStockAv,
        creds,
      });

  let computed = 0;
  let skipped = 0;

  for (const instrument of seedInstruments) {
    const { symbol, assetClass } = instrument;
    const closes = await loadCloseSeries(instrument);
    const indicators = computeMomentumFromCloses(closes, weights);

    if (!indicators) {
      skipped++;
      continue;
    }

    await withUserDb(userId, async (db) => {
      await db
        .insert(momentumSignals)
        .values({
          userId,
          symbol,
          assetClass,
          rsi14: dec(indicators.rsi14),
          macd: dec(indicators.macd, 6),
          macdSignal: dec(indicators.macdSignal, 6),
          macdHistogram: dec(indicators.macdHistogram, 6),
          strength52w: dec(indicators.strength52w),
          compositeScore: dec(indicators.compositeScore),
          signal: indicators.signal,
          computedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [
            momentumSignals.userId,
            momentumSignals.symbol,
            momentumSignals.assetClass,
          ],
          set: {
            rsi14: dec(indicators.rsi14),
            macd: dec(indicators.macd, 6),
            macdSignal: dec(indicators.macdSignal, 6),
            macdHistogram: dec(indicators.macdHistogram, 6),
            strength52w: dec(indicators.strength52w),
            compositeScore: dec(indicators.compositeScore),
            signal: indicators.signal,
            computedAt: new Date(),
          },
        });

      await db
        .update(holdings)
        .set({
          momentumScore: dec(indicators.compositeScore),
          momentumSignal: indicators.signal,
        })
        .where(
          and(
            eq(holdings.userId, userId),
            eq(holdings.symbol, symbol),
            eq(holdings.assetClass, assetClass),
          ),
        );
    });

    computed++;
  }

  return {
    userId,
    symbolsProcessed: uniqueSymbols.length,
    symbolsComputed: computed,
    symbolsSkipped: skipped,
    historySeeded: seedResult.seeded,
    computedAt: new Date().toISOString(),
  };
}

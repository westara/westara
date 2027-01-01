import "server-only";

import { and, asc, eq, inArray } from "drizzle-orm";
import { after } from "next/server";
import {
  appendPriceHistoryBarIfAbsent,
  fetchStockDailyHistory,
  type SeedPriceHistoryInstrument,
  seedPriceHistoryForSymbol,
} from "@/lib/captain/pricing/price-history-service";
import { dropPreBreakPriceHistory } from "@/lib/captain/pricing/price-lookup-shared";
import { resolvePricingCredentials } from "@/lib/captain/pricing/pricing-credentials";
import {
  BENCHMARK_INDEXES,
  BENCHMARK_MIN_BARS,
  type BenchmarkBar,
  type BenchmarkIndex,
  type BenchmarkIndexId,
  benchmarkCatchUpDays,
  benchmarkHistoryIsStale,
} from "@/lib/captain/reports/benchmark-shared";
import { withServiceDb } from "@/lib/db";
import { priceHistory } from "@/lib/db/domain-schema";
import { logger } from "@/lib/logger";

const BENCHMARK_ASSET_CLASS = "etf" as const;
/** Catch-up bars written in parallel per round, to spare the DB pool. */
const CATCH_UP_WRITE_BATCH = 25;

/** About two years of Xetra days — the longest tape the vendors return. */
const FULL_TAPE_DAYS = 504;
/** Below this many bars, fetch the full tape instead of the recent days. */
const FULL_TAPE_MIN_BARS = 400;
/** Fewest days asked for when only the newest bars are missing. */
const CATCH_UP_DAYS = 30;
/** One vendor try per index per server instance in this window. */
const RETRY_COOLDOWN_MS = 60 * 60 * 1000;

const lastAttemptAt = new Map<BenchmarkIndexId, number>();

function benchmarkInstrument(
  index: BenchmarkIndex,
): SeedPriceHistoryInstrument {
  return {
    symbol: index.symbol,
    assetClass: BENCHMARK_ASSET_CLASS,
    pricingTicker: index.symbol,
  };
}

/** Stored ETF closes per index, oldest first, glued-on regimes dropped. */
export async function loadBenchmarkBars(): Promise<
  Record<BenchmarkIndexId, BenchmarkBar[]>
> {
  const symbols = BENCHMARK_INDEXES.map((index) => index.symbol);
  const rows = await withServiceDb((db) =>
    db
      .select({
        symbol: priceHistory.symbol,
        priceDate: priceHistory.priceDate,
        close: priceHistory.close,
      })
      .from(priceHistory)
      .where(
        and(
          inArray(priceHistory.symbol, symbols),
          eq(priceHistory.assetClass, BENCHMARK_ASSET_CLASS),
        ),
      )
      .orderBy(asc(priceHistory.priceDate)),
  );

  const bySymbol = new Map<string, BenchmarkBar[]>();
  for (const row of rows) {
    const close = Number(row.close);
    if (!Number.isFinite(close) || close <= 0) continue;
    const list = bySymbol.get(row.symbol) ?? [];
    list.push({ date: String(row.priceDate), close });
    bySymbol.set(row.symbol, list);
  }

  return Object.fromEntries(
    BENCHMARK_INDEXES.map((index) => [
      index.id,
      dropPreBreakPriceHistory(bySymbol.get(index.symbol) ?? [], {
        assetClass: BENCHMARK_ASSET_CLASS,
      }),
    ]),
  ) as Record<BenchmarkIndexId, BenchmarkBar[]>;
}

/** Indexes whose stored tape is short or behind. */
export function staleBenchmarkIndexes(
  bars: Record<BenchmarkIndexId, readonly BenchmarkBar[]>,
  today: string,
): BenchmarkIndex[] {
  return BENCHMARK_INDEXES.filter((index) => {
    const tape = bars[index.id];
    return benchmarkHistoryIsStale({
      barCount: tape.length,
      lastBarDate: tape[tape.length - 1]?.date ?? null,
      today,
      minBars: BENCHMARK_MIN_BARS,
    });
  });
}

async function refreshOneIndex(
  index: BenchmarkIndex,
  storedBars: number,
  lastBarDate: string | null,
  today: string,
): Promise<void> {
  const instrument = benchmarkInstrument(index);
  const creds = await resolvePricingCredentials();
  if (storedBars < FULL_TAPE_MIN_BARS) {
    const seeded = await seedPriceHistoryForSymbol(instrument, {
      creds,
      targetDays: FULL_TAPE_DAYS,
      requireFullTarget: true,
    });
    // "cache": enough rows are stored, but a price break cut the usable tape
    // short. The seed fetches nothing then, so catch up the newest days below.
    if (seeded.source !== "cache") {
      logRefresh(index, seeded, "reports.benchmark.history_seeded");
      return;
    }
  }

  const { bars, source } = await fetchStockDailyHistory(
    instrument,
    creds,
    undefined,
    // Reach back to the newest stored bar, so a long gap fills in one go.
    benchmarkCatchUpDays({
      lastBarDate,
      today,
      minDays: CATCH_UP_DAYS,
      maxDays: FULL_TAPE_DAYS,
    }),
  );
  const missing = bars.filter((bar) => !lastBarDate || bar.date > lastBarDate);
  // A long gap can be hundreds of bars: write a few at a time, not all at once.
  let inserted = 0;
  for (let start = 0; start < missing.length; start += CATCH_UP_WRITE_BATCH) {
    const written = await Promise.all(
      missing.slice(start, start + CATCH_UP_WRITE_BATCH).map((bar) =>
        appendPriceHistoryBarIfAbsent({
          symbol: index.symbol,
          assetClass: BENCHMARK_ASSET_CLASS,
          priceDate: bar.date,
          close: bar.close,
        }),
      ),
    );
    inserted += written.filter(Boolean).length;
  }
  logRefresh(
    index,
    { inserted, source },
    "reports.benchmark.history_caught_up",
  );
}

/** A refresh only runs on a stale tape, so one that adds nothing has failed. */
function logRefresh(
  index: BenchmarkIndex,
  result: { inserted: number; source: string },
  event: string,
): void {
  const meta = { symbol: index.symbol, ...result };
  if (result.inserted > 0) logger.info(event, meta);
  else logger.warn("reports.benchmark.history_refresh_empty", meta);
}

/** Each index on its own: one vendor failure does not stop the others. */
async function refreshBenchmarkHistory(
  stale: readonly BenchmarkIndex[],
  bars: Record<BenchmarkIndexId, readonly BenchmarkBar[]>,
  today: string,
): Promise<void> {
  await Promise.all(
    stale.map(async (index) => {
      const tape = bars[index.id];
      try {
        await refreshOneIndex(
          index,
          tape.length,
          tape[tape.length - 1]?.date ?? null,
          today,
        );
      } catch (error) {
        logger.warn("reports.benchmark.history_refresh_failed", {
          symbol: index.symbol,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }),
  );
}

/**
 * Fetch short or behind index tapes after the response is sent, so the page
 * never waits on a vendor. At most one try per index per hour per instance.
 * Returns the indexes that were scheduled.
 */
export function scheduleBenchmarkHistoryRefresh(
  bars: Record<BenchmarkIndexId, readonly BenchmarkBar[]>,
  today: string,
  nowMs = Date.now(),
): BenchmarkIndexId[] {
  const due = staleBenchmarkIndexes(bars, today).filter(
    (index) => nowMs - (lastAttemptAt.get(index.id) ?? 0) >= RETRY_COOLDOWN_MS,
  );
  if (due.length === 0) return [];
  for (const index of due) lastAttemptAt.set(index.id, nowMs);

  const run = () => refreshBenchmarkHistory(due, bars, today);
  // `after()` may not fire under `next dev`; start it there without waiting.
  if (process.env.NODE_ENV === "development") {
    void run();
    return due.map((index) => index.id);
  }
  try {
    after(run);
  } catch (error) {
    // Outside a request (tests, scripts): start it without waiting.
    logger.warn("reports.benchmark.history_schedule_fallback", {
      error: error instanceof Error ? error.message : String(error),
    });
    void run();
  }
  return due.map((index) => index.id);
}

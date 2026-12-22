import "server-only";

import { sql } from "drizzle-orm";

import { SPARKLINE_POINTS } from "@/lib/captain/fleet/sparkline-shared";
import {
  type PriceInstrumentRef,
  priceFeedCacheKey,
  resolvePriceHistorySeries,
  uniquePriceHistoryLookupSymbols,
} from "@/lib/captain/pricing/price-lookup-shared";
import { withServiceDb } from "@/lib/db";

export type SparklineInstrumentRef = PriceInstrumentRef;

function num(value: string | number | null | undefined): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

type SparklineHistoryRow = {
  symbol: string;
  asset_class: string;
  price_date: string | Date | null;
  close: string | number;
};

/** Oldest → newest closes with their ISO bar dates (same length). */
export type SparklineSeries = {
  closes: number[];
  dates: string[];
};

function isoDay(value: string | Date | null): string | null {
  if (value == null) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime())
      ? null
      : value.toISOString().slice(0, 10);
  }
  const day = String(value).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
}

export async function getSparklineClosesForInstruments(
  instruments: SparklineInstrumentRef[],
): Promise<Map<string, SparklineSeries>> {
  const unique = [
    ...new Map(
      instruments.map((instrument) => [
        priceFeedCacheKey(instrument.symbol, instrument.assetClass),
        instrument,
      ]),
    ).values(),
  ];

  if (!unique.length) return new Map();

  const lookupSymbols = uniquePriceHistoryLookupSymbols(unique);
  if (!lookupSymbols.length) return new Map();

  const symbolIn = sql.join(
    lookupSymbols.map((symbol) => sql`${symbol}`),
    sql`, `,
  );

  return withServiceDb(async (db) => {
    const queryResult = await db.execute<SparklineHistoryRow>(sql`
      SELECT symbol, asset_class, price_date, close
      FROM (
        SELECT
          ph.symbol,
          ph.asset_class,
          ph.price_date,
          ph.close,
          ROW_NUMBER() OVER (
            PARTITION BY ph.symbol, ph.asset_class
            ORDER BY ph.price_date DESC
          ) AS rn
        FROM price_history ph
        WHERE ph.symbol IN (${symbolIn})
      ) ranked
      WHERE ranked.rn <= ${SPARKLINE_POINTS}
      ORDER BY ranked.symbol, ranked.asset_class, ranked.rn ASC
    `);

    const rows = queryResult.rows ?? queryResult;

    const buckets = new Map<string, number[]>();
    const dateBuckets = new Map<string, string[]>();
    for (const row of rows as SparklineHistoryRow[]) {
      const key = priceFeedCacheKey(row.symbol, row.asset_class);
      const close = num(row.close);
      const day = isoDay(row.price_date);
      if (close == null || day == null) continue;

      const bucket = buckets.get(key);
      if (!bucket) {
        buckets.set(key, [close]);
        dateBuckets.set(key, [day]);
        continue;
      }
      bucket.push(close);
      dateBuckets.get(key)?.push(day);
    }

    const result = new Map<string, SparklineSeries>();
    for (const instrument of unique) {
      const key = priceFeedCacheKey(instrument.symbol, instrument.assetClass);
      const series = resolvePriceHistorySeries(buckets, instrument);
      const dates = resolvePriceHistorySeries(dateBuckets, instrument);
      // Same bucket key → same length; drop dates if a mismatch ever slips in.
      result.set(key, {
        closes: series.length ? [...series].reverse() : [],
        dates:
          dates.length === series.length && series.length
            ? [...dates].reverse()
            : [],
      });
    }

    return result;
  });
}

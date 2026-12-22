import "server-only";

import { and, eq, sql } from "drizzle-orm";

import { resolveUsdEurRateForMark } from "@/lib/captain/fx/fx-service";
import { fetchXbtReferenceSnapshot } from "@/lib/captain/pricing/xbt-live-client";
import {
  XBT_FORK_BOOK_SYMBOL,
  XBT_LIVE_SOURCE,
} from "@/lib/captain/pricing/xbt-live-shared";
import { withServiceDb } from "@/lib/db";
import { holdings, priceCache, priceHistory } from "@/lib/db/domain-schema";
import { minutesSinceIso } from "@/lib/ops/market-data-integration-shared";
import {
  describeOpsXbtProbe,
  EMPTY_OPS_XBT_REFERENCE,
  type OpsXbtReferenceProbe,
  type OpsXbtReferenceStatus,
} from "@/lib/ops/market-data-xbt-shared";

const COIN_CLASS = "bitcoin" as const;

function asCount(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.trunc(n);
}

function isoDay(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const day = value.trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
}

function isoTime(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** Cache row, reference day, and how many books hold BTCB2. No captain ids. */
export async function readOpsXbtReferenceStatus(
  now = new Date(),
): Promise<OpsXbtReferenceStatus> {
  try {
    return await withServiceDb(async (db) => {
      const [row] = await db
        .select({
          price: priceCache.price,
          currency: priceCache.currency,
          source: priceCache.source,
          fetchedAt: priceCache.fetchedAt,
        })
        .from(priceCache)
        .where(
          and(
            eq(priceCache.symbol, XBT_FORK_BOOK_SYMBOL),
            eq(priceCache.assetClass, COIN_CLASS),
          ),
        )
        .limit(1);

      const [hist] = await db
        .select({
          referenceDate: sql<
            string | null
          >`max(${priceHistory.priceDate})::text`,
        })
        .from(priceHistory)
        .where(
          and(
            eq(priceHistory.symbol, XBT_FORK_BOOK_SYMBOL),
            eq(priceHistory.assetClass, COIN_CLASS),
          ),
        );

      const [books] = await db
        .select({
          n: sql<number>`count(distinct ${holdings.userId})::int`,
        })
        .from(holdings)
        .where(sql`upper(${holdings.symbol}) in ('BTCB2', 'BIP110')`);

      const source = row?.source?.trim() || null;
      const currency = row?.currency?.trim().toUpperCase() || null;
      const price = row ? Number(row.price) : null;
      const priceEur =
        source === XBT_LIVE_SOURCE &&
        currency === "EUR" &&
        price != null &&
        price > 0
          ? price
          : null;
      const fetchedAt = isoTime(row?.fetchedAt);

      return {
        readOk: true,
        cachePresent: priceEur != null,
        source,
        currency,
        priceEur,
        fetchedAt,
        ageMinutes: minutesSinceIso(fetchedAt, now.getTime()),
        referenceDate: isoDay(hist?.referenceDate),
        bookCount: asCount(books?.n),
      };
    });
  } catch {
    return EMPTY_OPS_XBT_REFERENCE;
  }
}

/**
 * One read of the shared xbt.live cache. Does not write a mark.
 * USD is not reported as EUR when the FX quote is missing.
 */
export async function probeOpsXbtReference(
  now = new Date(),
): Promise<OpsXbtReferenceProbe> {
  const started = Date.now();
  const snapshot = await fetchXbtReferenceSnapshot();
  const reference = snapshot.reference;
  const fx = reference ? await resolveUsdEurRateForMark() : null;
  const priceEur = reference && fx != null ? reference.priceUsd * fx : null;
  const fxOk = priceEur != null && priceEur > 0;
  const referenceDate = reference?.date ?? null;
  const priceUsd = reference?.priceUsd ?? null;
  return {
    generatedAt: now.toISOString(),
    ok: reference != null,
    referenceDate,
    priceUsd,
    method: reference?.method ?? null,
    livePrintUsd: snapshot.livePrintUsd,
    fxOk,
    priceEur: fxOk ? priceEur : null,
    detail: describeOpsXbtProbe({ referenceDate, priceUsd, fxOk }),
    latencyMs: Math.max(0, Date.now() - started),
  };
}

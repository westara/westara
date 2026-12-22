/**
 * Demo books are left out of the price cron. These loaders attach the shared
 * `price_cache` row for those tenants. Real books keep the holding stamp.
 */

import "server-only";

import { inArray } from "drizzle-orm";

import type { AssetClass } from "@/lib/captain/core/types";
import type {
  InstrumentFeedCacheSnapshot,
  InstrumentFeedHoldingSnapshot,
} from "@/lib/captain/pricing/instrument-feed-status-shared";
import { priceFeedStatusForInstrument } from "@/lib/captain/pricing/instrument-feed-status-shared";
import type { UserInstrumentRow } from "@/lib/captain/pricing/instrument-identity-shared";
import { priceFeedCacheKey } from "@/lib/captain/pricing/price-lookup-shared";
import type { CaptainDb } from "@/lib/db";
import { priceCache } from "@/lib/db/domain-schema";
import { demoUserIdsIn } from "@/lib/demo/demo-user-ids";

import {
  type FleetDemoCacheRow,
  resolveHoldingPriceFreshness,
} from "./demo-price-freshness-shared";

export type FleetDemoPriceBook<T extends FleetDemoCacheRow> = {
  demoUserIds: Set<string>;
  cacheByKey: Map<string, T>;
};

/**
 * Demo user ids plus the price-cache map for rows Fleet already selected.
 * An empty id set means every book in the batch is treated as real.
 */
export async function loadFleetDemoPriceBook<T extends FleetDemoCacheRow>(
  db: CaptainDb,
  userIds: readonly string[],
  rows: readonly T[],
): Promise<FleetDemoPriceBook<T>> {
  return {
    demoUserIds: await demoUserIdsIn(db, userIds),
    cacheByKey: new Map(
      rows.map((row) => [priceFeedCacheKey(row.symbol, row.assetClass), row]),
    ),
  };
}

function num(value: string | number | null | undefined): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * Feed status for instrument rows. A demo-only book takes a newer shared
 * cache stamp. Mixed or real books keep the holding stamp.
 */
export async function applyDemoInstrumentFeedFreshness(
  db: CaptainDb,
  userIds: readonly string[],
  instruments: UserInstrumentRow[],
  holdingBySymbol: ReadonlyMap<string, InstrumentFeedHoldingSnapshot>,
): Promise<UserInstrumentRow[]> {
  if (!instruments.length) return instruments;

  const cacheSymbols = [
    ...new Set(
      instruments.flatMap((instrument) =>
        instrument.symbol === instrument.pricingTicker
          ? [instrument.symbol]
          : [instrument.symbol, instrument.pricingTicker],
      ),
    ),
  ];
  const cacheRows = await db
    .select()
    .from(priceCache)
    .where(inArray(priceCache.symbol, cacheSymbols));

  const cacheByKey = new Map<
    string,
    InstrumentFeedCacheSnapshot & { source: string | null }
  >(
    cacheRows.map((row) => [
      `${row.assetClass as AssetClass}:${row.symbol}`,
      {
        lastPrice: num(row.price),
        fetchedAt: row.fetchedAt,
        source: row.source,
      },
    ]),
  );

  const ownerIds = [...new Set(userIds)];
  const demoIds = await demoUserIdsIn(db, ownerIds);
  const demoBook =
    ownerIds.length > 0 && ownerIds.every((id) => demoIds.has(id));

  return instruments.map((instrument) => {
    let holding = holdingBySymbol.get(instrument.symbol) ?? null;
    const cached =
      cacheByKey.get(`${instrument.assetClass}:${instrument.symbol}`) ??
      (instrument.symbol !== instrument.pricingTicker
        ? cacheByKey.get(`${instrument.assetClass}:${instrument.pricingTicker}`)
        : null) ??
      null;

    // Same demo rule as Fleet: a usable holding mark must not hide a newer
    // shared cache stamp. Mixed or real books keep the holding stamp.
    if (demoBook && holding && cached?.fetchedAt) {
      const resolved = resolveHoldingPriceFreshness({
        isDemo: true,
        holding: {
          assetClass: instrument.assetClass,
          currency: "",
          quantity: 1,
          avgCost: null,
          costBasisBase: null,
          lastPrice: holding.lastPrice,
          lastPriceNative: holding.lastPrice,
          marketValue: null,
          priceUpdatedAt: holding.priceUpdatedAt,
        },
        cache: {
          fetchedAt: cached.fetchedAt,
          price: cached.lastPrice,
          currency: null,
          source: cached.source,
          assetClass: instrument.assetClass,
        },
      });
      if (resolved.fromCache) {
        holding = { ...holding, priceUpdatedAt: resolved.priceUpdatedAt };
      }
    }

    return {
      ...instrument,
      priceFeedStatus: priceFeedStatusForInstrument({
        assetClass: instrument.assetClass,
        holding,
        cache: cached,
        pricingTicker: instrument.pricingTicker,
      }),
    };
  });
}

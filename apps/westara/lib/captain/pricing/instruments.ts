import "server-only";

import { and, eq, inArray } from "drizzle-orm";
import { isBtcSymbol } from "@/lib/captain/bridge/treasury-shared";
import { BITCOIN_ASSET_CLASS } from "@/lib/captain/core/asset-class-shared";
import type { AssetClass } from "@/lib/captain/core/types";
import { fleetInstrumentLookupKey } from "@/lib/captain/fleet/fleet-reconcile-shared";
import { revalidateFleetBridgeCachesForActorAndOwner } from "@/lib/captain/fleet/invalidate-fleet-caches";
import { getFxRatesToBase } from "@/lib/captain/fx/fx-service";
import {
  coingeckoSourceTag,
  resolveSharedCoingeckoId,
} from "@/lib/captain/pricing/crypto-pricing-route-shared";
import { applyDemoInstrumentFeedFreshness } from "@/lib/captain/pricing/demo-price-freshness";
import { applyPublishedIsinToUpsertPlan } from "@/lib/captain/pricing/instrument-identifiers";
import {
  holdingNativeFromVerifiedQuote,
  type InstrumentFeedHoldingSnapshot,
  isCoinInstrumentForPricing,
  normalizeEuPricingTicker,
  normalizeInstrumentSymbol,
  normalizePricingTicker,
  parseVerifiedInstrumentQuote,
  sharedSeedKeysForInstrument,
  shouldRekeyPriceHistoryOnListingChange,
  shouldStampHoldingAfterCommit,
  type UserInstrumentRow,
  type VerifiedInstrumentQuote,
  verifiedQuoteMaySeedGlobalCache,
} from "@/lib/captain/pricing/instrument-shared";
import { planUserInstrumentUpsertFields } from "@/lib/captain/pricing/instrument-upsert-shared";
import { markHoldingToMarket } from "@/lib/captain/pricing/mark-to-market-shared";
import { PRICE_CACHE_E2E_SOURCE } from "@/lib/captain/pricing/price-cache-source-shared";
import { ensurePriceHistoryForSymbol } from "@/lib/captain/pricing/price-history-service";
import { isPriceMarkWithinAttention } from "@/lib/captain/pricing/price-ttl-shared";
import { resolvePricingCredentials } from "@/lib/captain/pricing/pricing-credentials";
import { probeInstrumentQuote } from "@/lib/captain/pricing/quote-probe";
import {
  decideSharedPriceWrite,
  isValidSharedPrice,
} from "@/lib/captain/pricing/shared-price-guard-shared";
import {
  fetchGuardedXbtLiveEurMark,
  withXbtOnAddDeadline,
} from "@/lib/captain/pricing/xbt-live-mark";
import {
  isXbtForkSymbol,
  XBT_FORK_BOOK_SYMBOL,
  XBT_LIVE_SOURCE,
  XBT_MARK_MAX_EUR,
  xbtForkBookSymbol,
  xbtPriceIsMislabeledBitcoin,
} from "@/lib/captain/pricing/xbt-live-shared";
import { type CaptainDb, withOwnerDb } from "@/lib/db";
import {
  assetClassForDbWrite,
  assetClassFromDbRow,
} from "@/lib/db/asset-class-compat";
import { holdings, priceCache, userInstruments } from "@/lib/db/domain-schema";
import {
  assertLedgerWriteUserId,
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";
import { logger } from "@/lib/logger";

function dec(value: number, scale = 6): string {
  return value.toFixed(scale);
}

/**
 * Write shared price_cache rows for an instrument save. Each key goes through
 * the shared-row guard (no 0 / negative / NaN, no implausible jump against the
 * last good shared value). Returns the keys actually written.
 */
async function writeGlobalPriceCacheRows(input: {
  symbols: string[];
  assetClass: AssetClass;
  priceEur: number;
  changePct: number | null;
  source: string;
  /** Coin rows: only a row with this tag is a trusted reference. */
  expectedSource?: string | null;
}): Promise<string[]> {
  if (!input.symbols.length || !isValidSharedPrice(input.priceEur)) return [];
  return withOwnerDb(async (ownerDb) => {
    const assetClass = await assetClassForDbWrite(ownerDb, input.assetClass);
    const existingRows = await ownerDb
      .select()
      .from(priceCache)
      .where(
        and(
          inArray(priceCache.symbol, input.symbols),
          eq(priceCache.assetClass, assetClass),
        ),
      );
    const existingBySymbol = new Map(existingRows.map((r) => [r.symbol, r]));
    const fetchedAt = new Date();
    const changePct = input.changePct != null ? dec(input.changePct, 4) : null;
    const written: string[] = [];
    for (const symbol of input.symbols) {
      const fork = isXbtForkSymbol(symbol);
      if (fork && input.source !== XBT_LIVE_SOURCE) continue;
      const decision = decideSharedPriceWrite({
        nextPrice: input.priceEur,
        changePct: input.changePct,
        existing: existingBySymbol.get(symbol),
        expectedSource: fork ? XBT_LIVE_SOURCE : (input.expectedSource ?? null),
      });
      const mislabeled =
        fork &&
        decision.action === "reject" &&
        decision.reason === "implausible_jump" &&
        decision.previousPrice != null &&
        xbtPriceIsMislabeledBitcoin(decision.previousPrice, input.priceEur);
      if (decision.action === "reject" && !mislabeled) {
        logger.warn("pricing.instrument_commit.shared_mark_rejected", {
          symbol,
          assetClass,
          reason: decision.reason,
          nextPrice: input.priceEur,
          previousPrice: decision.previousPrice,
        });
        if (fork) {
          logger.warn("pricing.xbt_live.mark_skipped", { reason: "rejected" });
        }
        continue;
      }
      await ownerDb
        .insert(priceCache)
        .values({
          symbol,
          assetClass,
          price: dec(input.priceEur),
          currency: "EUR",
          changePct,
          source: input.source,
          // The day % is new; an older trade time must not date it.
          marketTime: null,
          fetchedAt,
        })
        .onConflictDoUpdate({
          target: [priceCache.symbol, priceCache.assetClass],
          set: {
            price: dec(input.priceEur),
            currency: "EUR",
            changePct,
            source: input.source,
            marketTime: null,
            fetchedAt,
          },
        });
      written.push(symbol);
    }
    return written;
  });
}

type SeededInstrumentQuote = {
  /** Server probe quote (vendor), usable for this tenant's own holdings. */
  quote: VerifiedInstrumentQuote;
  /** True when at least one shared price_cache row was written. */
  seededShared: boolean;
};

function usableXbtLiveCacheRow(
  row:
    | {
        price: unknown;
        source?: string | null;
        fetchedAt?: Date | string | null;
      }
    | undefined,
): number | null {
  if (!row || (row.source ?? "").trim() !== XBT_LIVE_SOURCE) return null;
  const raw = row.price;
  const price =
    typeof raw === "number" || typeof raw === "string" ? num(raw) : null;
  if (price == null || price <= 0 || price > XBT_MARK_MAX_EUR) return null;
  if (!isPriceMarkWithinAttention(row.fetchedAt)) return null;
  return price;
}

function xbtEurQuote(priceEur: number): VerifiedInstrumentQuote {
  return {
    priceEur,
    source: XBT_LIVE_SOURCE,
    changePct: null,
    resolvedTicker: XBT_FORK_BOOK_SYMBOL,
    nativeCurrency: "EUR",
    priceNative: priceEur,
  };
}

/**
 * Best-effort BTCB2 mark on save. Uses a fresh shared `xbt.live` row when one
 * exists; otherwise asks xbt.live (same USD→EUR conversion and plausibility
 * guard as the price cron). Bounded, never throws, never calls another vendor.
 */
/**
 * Shared on-add mark for BTCB2. Fresh xbt.live cache row, else one bounded
 * xbt.live fetch. Never CoinGecko or any Bitcoin source. Never throws.
 */
export async function ensureXbtLiveMarkOnAdd(): Promise<SeededInstrumentQuote | null> {
  return seedXbtForkPriceCache();
}

async function seedXbtForkPriceCache(): Promise<SeededInstrumentQuote | null> {
  try {
    const existing = await withOwnerDb(async (ownerDb) => {
      const assetClass = await assetClassForDbWrite(
        ownerDb,
        BITCOIN_ASSET_CLASS,
      );
      const [row] = await ownerDb
        .select()
        .from(priceCache)
        .where(
          and(
            eq(priceCache.symbol, XBT_FORK_BOOK_SYMBOL),
            eq(priceCache.assetClass, assetClass),
          ),
        )
        .limit(1);
      return row ?? null;
    });
    const cachedPrice = usableXbtLiveCacheRow(existing ?? undefined);
    if (cachedPrice != null) {
      return { quote: xbtEurQuote(cachedPrice), seededShared: false };
    }
    const quoted = await withXbtOnAddDeadline(
      fetchGuardedXbtLiveEurMark({ existing }),
    );
    if (quoted?.status !== "write") {
      if (quoted?.status === "rejected") {
        logger.warn("pricing.instrument_commit.shared_mark_rejected", {
          symbol: XBT_FORK_BOOK_SYMBOL,
          assetClass: BITCOIN_ASSET_CLASS,
          reason: quoted.reason,
          nextPrice: quoted.priceEur,
          previousPrice: quoted.previousPrice,
        });
      }
      return null;
    }
    const written = await writeGlobalPriceCacheRows({
      symbols: [XBT_FORK_BOOK_SYMBOL],
      assetClass: BITCOIN_ASSET_CLASS,
      priceEur: quoted.priceEur,
      changePct: null,
      source: XBT_LIVE_SOURCE,
      expectedSource: XBT_LIVE_SOURCE,
    });
    return {
      quote: xbtEurQuote(quoted.priceEur),
      seededShared: written.length > 0,
    };
  } catch (error) {
    logger.warn("pricing.xbt_live.on_add_failed", {
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

/**
 * Seed global price_cache from a **server** probe only, and only under keys
 * the server can vouch for (see {@link sharedSeedKeysForInstrument}).
 * A household's own CoinGecko id or an unverifiable listing still returns the
 * probe quote, but for this tenant's holdings only (no shared write).
 * Returns null when the probe failed.
 * BTCB2 is priced only from xbt.live (fresh shared row, else a bounded fetch).
 * A save never calls CoinGecko or any other vendor for that symbol.
 */
async function seedVerifiedInstrumentPriceCache(input: {
  symbol: string;
  assetClass: AssetClass;
  pricingTicker: string;
  isin?: string | null;
  wkn?: string | null;
  name?: string | null;
  coingeckoId?: string | null;
  creds: Awaited<ReturnType<typeof resolvePricingCredentials>>;
}): Promise<SeededInstrumentQuote | null> {
  if (isXbtForkSymbol(input.symbol)) return seedXbtForkPriceCache();
  const isCoin = isCoinInstrumentForPricing(input.assetClass, input.symbol);
  const allowlistId = isCoin ? resolveSharedCoingeckoId(input.symbol) : null;
  const userId = input.coingeckoId?.trim().toLowerCase() || null;
  // Shared only when the household's id is empty or IS the allowlist id.
  const sharedCoingeckoId =
    isCoin && allowlistId && (!userId || userId === allowlistId)
      ? allowlistId
      : null;
  const probe = await probeInstrumentQuote(input.creds, {
    assetClass: input.assetClass,
    pricingTicker: input.pricingTicker,
    displaySymbol: input.symbol,
    isin: input.isin,
    wkn: input.wkn,
    name: input.name,
    coingeckoId: sharedCoingeckoId ?? input.coingeckoId,
  });
  if (!probe.ok || !isValidSharedPrice(probe.priceEur)) {
    logger.warn("pricing.instrument_commit.probe_miss", {
      symbol: input.symbol,
      assetClass: input.assetClass,
      pricingTicker: input.pricingTicker,
      error: probe.error,
    });
    return null;
  }
  const priceEur = probe.priceEur;
  const source = probe.source ?? "yfinance";
  const quote: VerifiedInstrumentQuote = {
    priceEur,
    source,
    changePct: probe.changePct,
    resolvedTicker: probe.resolvedTicker ?? null,
    nativeCurrency: probe.nativeCurrency ?? null,
    priceNative: probe.priceNative ?? null,
  };

  // Never write E2E quote stubs into the global price_cache — it is shared across
  // all tenants (SaaS) and polluted ops freshness / health. Instrument still saves
  // with quoteVerifiedAt; live refresh fills real vendor marks later.
  if (!verifiedQuoteMaySeedGlobalCache(quote)) {
    logger.info("pricing.price_cache.skip_e2e_stub", {
      symbol: input.symbol,
      assetClass: input.assetClass,
      source: PRICE_CACHE_E2E_SOURCE,
    });
    return { quote, seededShared: false };
  }

  const symbols = sharedSeedKeysForInstrument({
    symbol: input.symbol,
    assetClass: input.assetClass,
    pricingTicker: input.pricingTicker,
    sharedCoingeckoId,
    resolvedTicker: probe.resolvedTicker,
  });
  if (!symbols.length) {
    logger.info("pricing.instrument_commit.household_only_quote", {
      symbol: input.symbol,
      assetClass: input.assetClass,
      pricingTicker: input.pricingTicker,
      householdCoingeckoId: isCoin && !sharedCoingeckoId,
    });
    return { quote, seededShared: false };
  }
  const tag = sharedCoingeckoId ? coingeckoSourceTag(sharedCoingeckoId) : null;
  const written = await writeGlobalPriceCacheRows({
    symbols,
    assetClass: input.assetClass,
    priceEur,
    changePct: probe.changePct,
    source: tag ?? source,
    expectedSource: tag,
  });
  return { quote, seededShared: written.length > 0 };
}

/**
 * Tenant-only fallback when the save-time vendor probe misses.
 * Does not touch global price_cache (shared across households).
 */
export async function stampHoldingsMarkForSymbolInDb(
  db: CaptainDb,
  userId: string,
  symbol: string,
  quote: VerifiedInstrumentQuote,
  options?: { onlyUnmarked?: boolean },
): Promise<number> {
  const rows = await db
    .select()
    .from(holdings)
    .where(and(eq(holdings.userId, userId), eq(holdings.symbol, symbol)));
  const targets = options?.onlyUnmarked
    ? rows.filter((row) =>
        shouldStampHoldingAfterCommit({
          probeSeededGlobalCache: true,
          holdingLastPrice: num(row.lastPrice),
        }),
      )
    : rows;
  if (!targets.length) return 0;

  const currencies = targets.map((row) =>
    String(row.currency ?? "EUR").toUpperCase(),
  );
  const fxToBase = await getFxRatesToBase(currencies, "EUR", undefined, {
    bookableOnly: true,
  });
  const now = new Date();
  let updated = 0;

  for (const row of targets) {
    const currency = String(row.currency ?? "EUR").toUpperCase();
    const fxRate = currency === "EUR" ? 1 : fxToBase.get(currency);
    // A fallback or missing rate must not refresh priceUpdatedAt.
    if (fxRate == null || !Number.isFinite(fxRate) || fxRate <= 0) continue;
    const native = holdingNativeFromVerifiedQuote({
      quote,
      holdingCurrency: currency,
      fxRateToBase: fxRate,
    });
    const mtm = markHoldingToMarket({
      quantity: num(row.quantity) ?? 0,
      avgCost: num(row.avgCost),
      costBasisBase: num(row.costBasisBase),
      assetClass: String(row.assetClass),
      currency,
      fxRate,
      cachedPriceNative: native,
      storedLastPriceNative: num(row.lastPriceNative),
      storedLastPrice: num(row.lastPrice),
      storedMarketValue: num(row.marketValue),
    });
    await db
      .update(holdings)
      .set({
        lastPriceNative: dec(mtm.lastPriceNative),
        lastPrice: dec(mtm.lastPrice),
        marketValue: dec(mtm.marketValue, 2),
        unrealizedPnl:
          mtm.unrealizedPnl != null ? dec(mtm.unrealizedPnl, 2) : null,
        unrealizedPct:
          mtm.unrealizedPct != null ? dec(mtm.unrealizedPct, 4) : null,
        priceUpdatedAt: now,
        updatedAt: now,
      })
      .where(eq(holdings.id, row.id));
    updated += 1;
  }

  logger.info("pricing.instrument_commit.tenant_stamp", {
    userId,
    symbol,
    holdingsUpdated: updated,
    source: quote.source,
  });
  return updated;
}

function num(value: string | number | null | undefined): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function mergeHoldingSnapshot(
  existing: InstrumentFeedHoldingSnapshot | undefined,
  row: { lastPrice: string | number | null; priceUpdatedAt: Date | null },
): InstrumentFeedHoldingSnapshot {
  const lastPrice = num(row.lastPrice);
  const priceUpdatedAt = row.priceUpdatedAt;
  if (!existing) {
    return { lastPrice, priceUpdatedAt };
  }

  const merged: InstrumentFeedHoldingSnapshot = { ...existing };
  if (
    priceUpdatedAt &&
    (!merged.priceUpdatedAt ||
      new Date(priceUpdatedAt).getTime() >
        new Date(merged.priceUpdatedAt).getTime())
  ) {
    merged.priceUpdatedAt = priceUpdatedAt;
  }
  if (lastPrice != null && lastPrice > 0) {
    merged.lastPrice = lastPrice;
  }
  return merged;
}

async function enrichInstrumentsWithFeedStatus(
  db: CaptainDb,
  userIds: readonly string[],
  instruments: UserInstrumentRow[],
): Promise<UserInstrumentRow[]> {
  if (!instruments.length) return instruments;

  const symbols = [...new Set(instruments.map((row) => row.symbol))];
  const holdingRows = await db
    .select({
      symbol: holdings.symbol,
      lastPrice: holdings.lastPrice,
      priceUpdatedAt: holdings.priceUpdatedAt,
    })
    .from(holdings)
    .where(
      and(
        ledgerUserIdPredicate(holdings.userId, userIds),
        inArray(holdings.symbol, symbols),
      ),
    );

  const holdingBySymbol = new Map<string, InstrumentFeedHoldingSnapshot>();
  for (const row of holdingRows) {
    holdingBySymbol.set(
      row.symbol,
      mergeHoldingSnapshot(holdingBySymbol.get(row.symbol), row),
    );
  }

  return applyDemoInstrumentFeedFreshness(
    db,
    userIds,
    instruments,
    holdingBySymbol,
  );
}

export type UpsertUserInstrumentInput = {
  symbol: string;
  name?: string | null;
  assetClass: AssetClass;
  pricingTicker: string;
  isin?: string | null;
  wkn?: string | null;
  coingeckoId?: string | null;
  /** Report NAV. Omitted keeps the stored mode (market on insert). */
  quoteMode?: "market" | "statement";
  markQuoteVerified?: boolean;
  /**
   * Sheet "Test live quote" result. Used only to stamp **this tenant's**
   * holdings when the save-time vendor probe misses. Never written to the
   * shared global price_cache.
   */
  verifiedQuote?: unknown;
};

function mapRow(row: typeof userInstruments.$inferSelect): UserInstrumentRow {
  const symbol = xbtForkBookSymbol(row.symbol) ?? row.symbol;
  const assetClass =
    isBtcSymbol(symbol) || isXbtForkSymbol(symbol)
      ? BITCOIN_ASSET_CLASS
      : assetClassFromDbRow(String(row.assetClass));
  return {
    symbol,
    name: row.name,
    assetClass,
    pricingTicker: isBtcSymbol(symbol)
      ? "BTC"
      : isXbtForkSymbol(symbol)
        ? XBT_FORK_BOOK_SYMBOL
        : row.pricingTicker,
    isin: row.isin,
    wkn: row.wkn,
    coingeckoId: isXbtForkSymbol(symbol) ? null : row.coingeckoId,
    quoteMode: row.quoteMode === "statement" ? "statement" : "market",
    quoteVerifiedAt: row.quoteVerifiedAt?.toISOString() ?? null,
    priceFeedStatus: "unresolved",
  };
}

export async function listUserInstruments(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<UserInstrumentRow[]> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return [];
  return withHouseholdLedgerDb(scope, async (db) => {
    const rows = await db
      .select()
      .from(userInstruments)
      .where(ledgerUserIdPredicate(userInstruments.userId, scope.filterUserIds))
      .orderBy(userInstruments.symbol);
    return enrichInstrumentsWithFeedStatus(
      db,
      scope.filterUserIds,
      rows.map(mapRow),
    );
  });
}

export async function getUserInstrument(
  actorUserId: string,
  symbolInput: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<UserInstrumentRow | null> {
  const symbol = normalizeInstrumentSymbol(symbolInput);
  if (!symbol) return null;
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return null;

  return withHouseholdLedgerDb(scope, async (db) => {
    const rows = await db
      .select()
      .from(userInstruments)
      .where(
        and(
          ledgerUserIdPredicate(userInstruments.userId, scope.filterUserIds),
          eq(userInstruments.symbol, symbol),
        ),
      );
    const row =
      rows.find((candidate) => candidate.userId === actorUserId) ?? rows[0];
    if (!row) return null;
    const [enriched] = await enrichInstrumentsWithFeedStatus(
      db,
      [row.userId],
      [mapRow(row)],
    );
    return enriched ?? null;
  });
}

export async function getUserInstrumentsBySymbolsForUserIds(
  db: CaptainDb,
  userIds: readonly string[],
  symbols: string[],
): Promise<Map<string, UserInstrumentRow>> {
  const normalized = [
    ...new Set(symbols.map(normalizeInstrumentSymbol).filter(Boolean)),
  ];
  const map = new Map<string, UserInstrumentRow>();
  if (!normalized.length || userIds.length === 0) return map;

  const rows = await db
    .select()
    .from(userInstruments)
    .where(
      and(
        ledgerUserIdPredicate(userInstruments.userId, userIds),
        inArray(userInstruments.symbol, normalized),
      ),
    );

  const mapped = rows.map(mapRow);
  const enriched = await enrichInstrumentsWithFeedStatus(db, userIds, mapped);
  for (let i = 0; i < enriched.length; i += 1) {
    const instrument = enriched[i];
    const ownerId = rows[i]?.userId;
    if (!instrument || !ownerId) continue;
    map.set(fleetInstrumentLookupKey(ownerId, instrument.symbol), instrument);
  }
  return map;
}

export async function getUserInstrumentsBySymbols(
  db: CaptainDb,
  userId: string,
  symbols: string[],
): Promise<Map<string, UserInstrumentRow>> {
  const byOwner = await getUserInstrumentsBySymbolsForUserIds(
    db,
    [userId],
    symbols,
  );
  const map = new Map<string, UserInstrumentRow>();
  for (const instrument of byOwner.values()) {
    map.set(instrument.symbol, instrument);
  }
  return map;
}

/** Persist result so PATCH can reuse the probe gate instead of inferring from cache. */
export type UpsertUserInstrumentCommit = {
  instrument: UserInstrumentRow;
  /** True when the save-time vendor probe wrote global price_cache. */
  probeSeededGlobalCache: boolean;
  previousPricingTicker: string | null;
};

export async function rekeyPriceHistoryAfterListingCommit(input: {
  userId: string;
  symbol: string;
  assetClass: AssetClass;
  previousPricingTicker: string | null;
  nextPricingTicker: string;
}) {
  if (
    !shouldRekeyPriceHistoryOnListingChange({
      symbol: input.symbol,
      assetClass: input.assetClass,
      previousPricingTicker: input.previousPricingTicker,
      nextPricingTicker: input.nextPricingTicker,
    })
  ) {
    return;
  }
  try {
    const creds = await resolvePricingCredentials(input.userId);
    await ensurePriceHistoryForSymbol(
      {
        symbol: input.symbol,
        assetClass: input.assetClass,
        pricingTicker: input.nextPricingTicker,
      },
      { creds },
    );
  } catch (error) {
    logger.warn("pricing.instrument_commit.history_rekey_failed", {
      userId: input.userId,
      symbol: input.symbol,
      previousPricingTicker: input.previousPricingTicker,
      nextPricingTicker: input.nextPricingTicker,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * Persist Price listing + optional live mark inside an open tenant tx.
 * After commit, callers that own the request (upsertUserInstrument /
 * updateFleetHoldingMetadata) must expire fleet/bridge/bar caches.
 */
export async function upsertUserInstrumentInDb(
  db: CaptainDb,
  userId: string,
  input: UpsertUserInstrumentInput,
): Promise<UpsertUserInstrumentCommit> {
  const normalized = normalizeInstrumentSymbol(input.symbol);
  const symbol = xbtForkBookSymbol(normalized) ?? normalized;
  const fork = isXbtForkSymbol(symbol);
  const assetClass = await assetClassForDbWrite(
    db,
    isBtcSymbol(symbol) || fork ? BITCOIN_ASSET_CLASS : input.assetClass,
  );
  const pricingTicker = isBtcSymbol(symbol)
    ? "BTC"
    : fork
      ? XBT_FORK_BOOK_SYMBOL
      : assetClass === "eu_equity" || assetClass === "etf"
        ? normalizeEuPricingTicker(input.pricingTicker)
        : normalizePricingTicker(input.pricingTicker);
  if (!symbol || !pricingTicker) {
    throw new Error("INVALID_INSTRUMENT");
  }

  const now = new Date();

  const [existing] = await db
    .select({
      id: userInstruments.id,
      pricingTicker: userInstruments.pricingTicker,
      name: userInstruments.name,
      isin: userInstruments.isin,
      wkn: userInstruments.wkn,
      coingeckoId: userInstruments.coingeckoId,
    })
    .from(userInstruments)
    .where(
      and(
        eq(userInstruments.userId, userId),
        eq(userInstruments.symbol, symbol),
      ),
    )
    .limit(1);

  let planned = planUserInstrumentUpsertFields({
    name: input.name,
    isin: input.isin,
    wkn: input.wkn,
    coingeckoId: fork ? null : input.coingeckoId,
    markQuoteVerified: input.markQuoteVerified,
    pricingTicker,
    existing: existing
      ? {
          pricingTicker: existing.pricingTicker,
          name: existing.name,
          isin: existing.isin,
          wkn: existing.wkn,
          coingeckoId: existing.coingeckoId,
        }
      : null,
  });

  planned = applyPublishedIsinToUpsertPlan(planned, {
    existingIsin: existing?.isin,
    existingWkn: existing?.wkn,
    symbol,
  });

  const quoteVerifiedAtValue =
    planned.quoteVerifiedAt === "now"
      ? now
      : planned.quoteVerifiedAt === null
        ? null
        : undefined;

  // Insert requires concrete values; update only sets defined plan fields.
  const insertValues = {
    userId,
    symbol,
    name: planned.name !== undefined ? planned.name : null,
    assetClass,
    pricingTicker,
    isin: planned.isin !== undefined ? planned.isin : null,
    wkn: planned.wkn !== undefined ? planned.wkn : null,
    coingeckoId: planned.coingeckoId !== undefined ? planned.coingeckoId : null,
    quoteMode: input.quoteMode ?? "market",
    quoteVerifiedAt:
      planned.quoteVerifiedAt === "now"
        ? now
        : planned.quoteVerifiedAt === null
          ? null
          : null,
    updatedAt: now,
  };

  const [row] = existing
    ? await db
        .update(userInstruments)
        .set({
          assetClass,
          pricingTicker,
          ...(planned.name !== undefined ? { name: planned.name } : {}),
          ...(planned.isin !== undefined ? { isin: planned.isin } : {}),
          ...(planned.wkn !== undefined ? { wkn: planned.wkn } : {}),
          ...(planned.coingeckoId !== undefined
            ? { coingeckoId: planned.coingeckoId }
            : {}),
          ...(quoteVerifiedAtValue !== undefined
            ? { quoteVerifiedAt: quoteVerifiedAtValue }
            : {}),
          ...(input.quoteMode ? { quoteMode: input.quoteMode } : {}),
          updatedAt: now,
        })
        .where(eq(userInstruments.id, existing.id))
        .returning()
    : await db.insert(userInstruments).values(insertValues).returning();

  if (!row) throw new Error("UPSERT_FAILED");

  let probeSeededGlobalCache = false;
  let serverTenantQuote: VerifiedInstrumentQuote | null = null;

  // Listing market lives on the holding too (US-listed vs Europe-listed).
  // Sync before applying cache so `eu_equity:A2QL4H` matches the book row.
  if (
    input.markQuoteVerified &&
    input.assetClass !== "cash" &&
    input.assetClass !== "other"
  ) {
    await db
      .update(holdings)
      .set({ assetClass, updatedAt: now })
      .where(and(eq(holdings.userId, userId), eq(holdings.symbol, symbol)));
  }

  if (input.markQuoteVerified) {
    const verifiedQuote = parseVerifiedInstrumentQuote(input.verifiedQuote);
    try {
      const creds = await resolvePricingCredentials(userId);
      const seeded = await seedVerifiedInstrumentPriceCache({
        symbol,
        assetClass,
        pricingTicker,
        isin: planned.isin !== undefined ? planned.isin : row.isin,
        wkn: planned.wkn !== undefined ? planned.wkn : row.wkn,
        name: planned.name !== undefined ? planned.name : row.name,
        coingeckoId:
          planned.coingeckoId !== undefined
            ? planned.coingeckoId
            : row.coingeckoId,
        creds,
      });
      probeSeededGlobalCache = seeded?.seededShared ?? false;
      // Probe quote that could not go into a shared row (household CoinGecko
      // id, unverifiable listing): it may still mark this tenant's holdings.
      if (
        seeded &&
        verifiedQuoteMaySeedGlobalCache(seeded.quote) &&
        (!seeded.seededShared || isXbtForkSymbol(symbol))
      ) {
        // Shared write: other listings stamp only holdings apply left unmarked.
        // BTCB2 still passes the quote through so a missed apply (fresh save,
        // zero mark) is filled from the same xbt.live EUR price.
        serverTenantQuote = seeded.quote;
      }
      // Dynamic import avoids instruments ↔ price-service cycle. Apply seeded
      // cache onto holdings so Positionen updates without a manual bar refresh.
      const { applyCachedPricesInDb } = await import(
        "@/lib/captain/pricing/price-service"
      );
      await applyCachedPricesInDb(db, userId);
    } catch (error) {
      logger.warn("pricing.instrument_commit.apply_failed", {
        userId,
        symbol,
        pricingTicker,
        error: error instanceof Error ? error.message : String(error),
      });
    }

    // Fallback only — never overwrite a successful apply with the sheet quote.
    // Tenant-only: prefer the server probe quote over the client's sheet quote.
    const tenantQuote = serverTenantQuote ?? verifiedQuote;
    if (tenantQuote) {
      try {
        await stampHoldingsMarkForSymbolInDb(db, userId, symbol, tenantQuote, {
          onlyUnmarked: probeSeededGlobalCache,
        });
      } catch (error) {
        logger.warn("pricing.instrument_commit.tenant_stamp_failed", {
          userId,
          symbol,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  const [enriched] = await enrichInstrumentsWithFeedStatus(
    db,
    [userId],
    [mapRow(row)],
  );
  return {
    instrument: enriched ?? mapRow(row),
    probeSeededGlobalCache,
    previousPricingTicker: existing?.pricingTicker ?? null,
  };
}

export async function upsertUserInstrument(
  actorUserId: string,
  input: UpsertUserInstrumentInput,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<UserInstrumentRow> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);
  const { instrument, previousPricingTicker } = await withHouseholdLedgerDb(
    scope,
    (db) => upsertUserInstrumentInDb(db, userId, input),
  );
  // Expire fleet / bridge / bar caches after the tx commits so header
  // "need feed" and SSR Positionen read the new listing + mark.
  await revalidateFleetBridgeCachesForActorAndOwner(actorUserId, userId);
  await rekeyPriceHistoryAfterListingCommit({
    userId,
    symbol: instrument.symbol,
    assetClass: instrument.assetClass,
    previousPricingTicker,
    nextPricingTicker: instrument.pricingTicker,
  });
  return instrument;
}

export async function testUserInstrumentQuote(
  actorUserId: string,
  input: {
    assetClass: AssetClass;
    pricingTicker?: string;
    coingeckoId?: string | null;
    displaySymbol?: string;
    isin?: string | null;
    wkn?: string | null;
    name?: string | null;
  },
) {
  // Credentials stay personal (actor); quote probe is not tenant data write.
  const creds = await resolvePricingCredentials(actorUserId);
  return probeInstrumentQuote(creds, input);
}

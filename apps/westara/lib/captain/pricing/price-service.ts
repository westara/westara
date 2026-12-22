import "server-only";

import { and, desc, eq, lt } from "drizzle-orm";
import { refreshFxRates } from "@/lib/captain/fx/fx-service";
import { DEFAULT_PORTFOLIO_BASE } from "@/lib/captain/fx/fx-shared";
import {
  buildPricingRefreshPlan,
  failedSymbolsForAuditLog,
} from "@/lib/captain/pricing/crypto-pricing-route-shared";
import { getUserInstrumentsBySymbols } from "@/lib/captain/pricing/instruments";
import { purgeUnverifiedSharedCoinCacheRows } from "@/lib/captain/pricing/price-cache-admin";
import {
  buildQuoteHintsFromPlan,
  refreshPriceCacheForSymbols,
} from "@/lib/captain/pricing/price-cache-refresh";
import {
  applyPricesToUserHoldings,
  fetchHouseholdCoinMarks,
  loadEtoroConnectedAccountIds,
} from "@/lib/captain/pricing/price-service-apply";
import {
  fxPairsTowardBase,
  loadPortfolioBaseCurrency,
} from "@/lib/captain/pricing/price-service-fx";
import {
  dec,
  num,
  PRICE_REFRESH_USER_APPLY_ERROR_PREFIX,
  type PriceRefreshResult,
  type SymbolKey,
  symbolKey,
  todayBerlin,
} from "@/lib/captain/pricing/price-service-shared";
import { resolvePricingCredentials } from "@/lib/captain/pricing/pricing-credentials";
import { buildAumSnapshotBreakdown } from "@/lib/captain/reports/aum-snapshot-breakdown-shared";
import {
  type CronFanOutRequest,
  type CronFanOutSummary,
  emptyFanOutSummary,
  parseCronFanOutSearchParams,
  selectIdsForFanOut,
  shouldStopForBudget,
} from "@/lib/cron/cron-fan-out-shared";
import {
  type CaptainDb,
  withCronTenantDb,
  withServiceDb,
  withUserDb,
} from "@/lib/db";
import {
  listDistinctFleetSymbols,
  listFleetPricingHoldingRows,
  listFleetUserIds,
} from "@/lib/db/cron-queries";
import { withDeadlockRetry } from "@/lib/db/deadlock-retry";
import {
  accounts,
  aumSnapshots,
  holdings,
  priceCache,
} from "@/lib/db/domain-schema";
import { logger } from "@/lib/logger";

export type { HouseholdCoinMark } from "@/lib/captain/pricing/price-service-apply";
export {
  type FleetPriceRefreshResponse,
  PRICE_REFRESH_USER_APPLY_ERROR_PREFIX,
  type PriceRefreshResult,
} from "@/lib/captain/pricing/price-service-shared";

/** Newest global price_cache mark — used by cron off-hours skip policy. */
export async function getNewestPriceCacheFetchedAt(): Promise<Date | null> {
  return withServiceDb(async (db) => {
    const [row] = await db
      .select({ fetchedAt: priceCache.fetchedAt })
      .from(priceCache)
      .orderBy(desc(priceCache.fetchedAt))
      .limit(1);
    const raw = row?.fetchedAt;
    if (raw == null) return null;
    if (raw instanceof Date && Number.isFinite(raw.getTime())) return raw;
    const ms = Date.parse(String(raw));
    return Number.isFinite(ms) ? new Date(ms) : null;
  });
}

async function upsertAumSnapshot(
  db: CaptainDb,
  userId: string,
  totals: {
    totalAum: number;
    totalCost: number;
    btcWeightPct: number;
    cashAum: number;
    investedAum: number;
    statementAum?: number;
    positionCount: number;
  },
): Promise<{ dayChange: number; dayChangePct: number }> {
  const snapshotDate = todayBerlin();

  const [prior] = await db
    .select({
      totalAum: aumSnapshots.totalAum,
      snapshotDate: aumSnapshots.snapshotDate,
    })
    .from(aumSnapshots)
    .where(
      and(
        eq(aumSnapshots.userId, userId),
        lt(aumSnapshots.snapshotDate, snapshotDate),
      ),
    )
    .orderBy(desc(aumSnapshots.snapshotDate))
    .limit(1);

  const priorAum = num(prior?.totalAum) ?? totals.totalAum;
  const dayChange = totals.totalAum - priorAum;
  const dayChangePct = priorAum > 0 ? (dayChange / priorAum) * 100 : 0;

  const breakdown = buildAumSnapshotBreakdown({
    cashAum: totals.cashAum,
    investedAum: totals.investedAum,
    statementAum: totals.statementAum,
    positionCount: totals.positionCount,
  });

  await db
    .insert(aumSnapshots)
    .values({
      userId,
      snapshotDate,
      totalAum: dec(totals.totalAum, 2),
      totalCost: dec(totals.totalCost, 2),
      dayChange: dec(dayChange, 2),
      dayChangePct: dec(dayChangePct, 4),
      btcWeight: dec(totals.btcWeightPct, 4),
      breakdown,
    })
    .onConflictDoUpdate({
      target: [aumSnapshots.userId, aumSnapshots.snapshotDate],
      set: {
        totalAum: dec(totals.totalAum, 2),
        totalCost: dec(totals.totalCost, 2),
        dayChange: dec(dayChange, 2),
        dayChangePct: dec(dayChangePct, 4),
        btcWeight: dec(totals.btcWeightPct, 4),
        breakdown,
      },
    });

  return { dayChange, dayChangePct };
}

/** Apply global price_cache within an open tenant transaction (no external fetch). */
export async function applyCachedPricesInDb(
  db: CaptainDb,
  userId: string,
): Promise<{
  holdingsUpdated: number;
  totalAum: number;
}> {
  // Realign book currency from logbook lots / EU listings before MTM so sticky
  // USD badges drop on price refresh (not only full Fleet rebuild).
  const { healHoldingBookCurrenciesInDb } = await import(
    "@/lib/captain/fleet/holdings-currency-heal"
  );
  await healHoldingBookCurrenciesInDb(db, userId);

  const baseCurrency = await loadPortfolioBaseCurrency(db, userId);
  const applied = await applyPricesToUserHoldings(db, userId, baseCurrency);
  return {
    holdingsUpdated: applied.holdingsUpdated,
    totalAum: applied.totalAum,
  };
}

/** Apply global price_cache to this user's holdings (no external quote fetch). */
export async function applyCachedPricesToUserHoldings(userId: string): Promise<{
  holdingsUpdated: number;
  totalAum: number;
}> {
  return withDeadlockRetry(() =>
    withUserDb(userId, (db) => applyCachedPricesInDb(db, userId)),
  );
}

export async function refreshFleetPrices(
  userId: string,
): Promise<PriceRefreshResult> {
  const creds = await resolvePricingCredentials(userId);

  // Tenant txs set idle_in_transaction_session_timeout = 10s. Quote HTTP
  // (CoinGecko / Yahoo / AV throttle) must not run while withUserDb is open —
  // same split as cron: short read, cache+FX outside, short apply.
  const prep = await withUserDb(userId, async (db) => {
    const userHoldings = await db
      .select({
        symbol: holdings.symbol,
        assetClass: holdings.assetClass,
        name: holdings.name,
        avgCost: holdings.avgCost,
        currency: holdings.currency,
        accountId: holdings.accountId,
        accountType: accounts.accountType,
        accountName: accounts.name,
        institutionName: accounts.institutionName,
      })
      .from(holdings)
      .leftJoin(accounts, eq(holdings.accountId, accounts.id))
      .where(eq(holdings.userId, userId));

    const etoroAccountIds = await loadEtoroConnectedAccountIds(db, [
      ...new Set(userHoldings.map((row) => row.accountId)),
    ]);
    const baseCurrency = await loadPortfolioBaseCurrency(db, userId);
    const instruments = await getUserInstrumentsBySymbols(
      db,
      userId,
      userHoldings.map((h) => h.symbol),
    );
    return { userHoldings, baseCurrency, instruments, etoroAccountIds };
  });

  const { userHoldings, baseCurrency, instruments, etoroAccountIds } = prep;
  // Same plan as the scheduled refresh: coins route to CoinGecko by context
  // (never a stock mark), stocks never route to CoinGecko.
  const plan = buildPricingRefreshPlan(
    userHoldings
      .filter((h) => instruments.get(h.symbol)?.quoteMode !== "statement")
      .map((h) => {
        const instrument = instruments.get(h.symbol);
        return {
          symbol: h.symbol,
          assetClass: String(h.assetClass),
          accountType: h.accountType,
          accountName: h.accountName,
          institutionName: h.institutionName,
          etoroConnected: etoroAccountIds.has(h.accountId),
          instrumentCoingeckoId: instrument?.coingeckoId ?? null,
          instrumentIsin: instrument?.isin ?? null,
          instrumentName: instrument?.name ?? null,
          pricingTicker: instrument?.pricingTicker ?? null,
          name: h.name,
          avgCost: h.avgCost,
          currency: String(h.currency ?? baseCurrency),
        };
      }),
  );
  const keys = plan.keys as SymbolKey[];
  // Cost guard in the user's base (unchanged behavior for the manual path).
  const instrumentByKey = await buildQuoteHintsFromPlan(plan, baseCurrency);

  const cacheResult = await withServiceDb((serviceDb) =>
    refreshPriceCacheForSymbols(serviceDb, keys, creds, instrumentByKey),
  );
  // This household's own coin ids: quoted for its holdings only.
  const householdCoinMarks = await fetchHouseholdCoinMarks(
    plan.householdCoins,
    creds,
  );
  await refreshFxRates(fxPairsTowardBase(baseCurrency));

  return withDeadlockRetry(() =>
    withUserDb(userId, async (db) => {
      const applied = await applyPricesToUserHoldings(
        db,
        userId,
        baseCurrency,
        householdCoinMarks,
      );
      const snapshot = await upsertAumSnapshot(db, userId, {
        totalAum: applied.totalAum,
        totalCost: applied.totalCost,
        btcWeightPct: applied.btcWeightPct,
        cashAum: applied.cashAum,
        investedAum: applied.investedAum,
        statementAum: applied.statementAum,
        positionCount: applied.positionCount,
      });

      return {
        userId,
        symbolsRequested: new Set(keys.map(symbolKey)).size,
        symbolsFetched: cacheResult.fetched,
        symbolsCached: cacheResult.cached,
        symbolsFailed: cacheResult.failed,
        holdingsUpdated: applied.holdingsUpdated,
        totalAum: applied.totalAum,
        dayChange: snapshot.dayChange,
        dayChangePct: snapshot.dayChangePct,
        btcWeightPct: applied.btcWeightPct,
        fetchedAt: new Date().toISOString(),
        errors: cacheResult.errors,
      };
    }),
  );
}

/** Max failing shared keys named in the shard summary log. */
export const CRON_FAILED_SYMBOLS_LOG_CAP = 50;

function capAuditFailedSymbols(keys: readonly string[]): {
  failedSymbols: string[];
  failedSymbolsTruncated: boolean;
} {
  const audited = failedSymbolsForAuditLog(keys);
  if (audited.length <= CRON_FAILED_SYMBOLS_LOG_CAP) {
    return { failedSymbols: audited, failedSymbolsTruncated: false };
  }
  const placeholder = audited.at(-1);
  const counted = placeholder?.startsWith("<") ? placeholder : null;
  if (!counted) {
    return {
      failedSymbols: audited.slice(0, CRON_FAILED_SYMBOLS_LOG_CAP),
      failedSymbolsTruncated: true,
    };
  }
  return {
    failedSymbols: [
      ...audited.slice(0, CRON_FAILED_SYMBOLS_LOG_CAP - 1),
      counted,
    ],
    failedSymbolsTruncated: true,
  };
}

export type AllFleetPricesRefreshOutcome = {
  results: PriceRefreshResult[];
  fanOut: CronFanOutSummary;
  cacheMs: number;
  applyMs: number;
  /**
   * Shared cache refresh of this shard (shard 0 only), counted ONCE. Note:
   * `results[].symbolsFailed` repeats this count per tenant, so a sum over
   * results is `failed × tenants`.
   */
  cache: {
    keys: number;
    fetched: number;
    cached: number;
    failed: number;
    /** Failing shared keys (`SYMBOL:class`), capped; no household data. */
    failedSymbols: string[];
    failedSymbolsTruncated: boolean;
  };
};

export function parsePriceRefreshFanOut(request: Request): CronFanOutRequest {
  return parseCronFanOutSearchParams(new URL(request.url).searchParams);
}

/**
 * Cron entry: global `price_cache` once (shard 0), then apply marks to a
 * hash-sharded tenant batch. Prod runs one shard (`?shard=0&shards=1`, see
 * vercel.json); `shards>1` still fans out when a run outgrows its budget.
 */
export async function refreshAllFleetPrices(
  request?: CronFanOutRequest,
): Promise<AllFleetPricesRefreshOutcome> {
  const fanOutReq =
    request ?? parseCronFanOutSearchParams(new URLSearchParams());
  const creds = await resolvePricingCredentials(null);
  const distinctUsers = await listFleetUserIds();
  const selected = selectIdsForFanOut(distinctUsers, fanOutReq);
  // Same hints as the manual refresh (CoinGecko id, listing, account
  // context). Read once: shard 0 refreshes the shared cache from it, and every
  // shard quotes its own users' household-scoped coins from it.
  const pricingRows = await listFleetPricingHoldingRows();
  const plan = buildPricingRefreshPlan(pricingRows);

  let cacheResult = {
    fetched: 0,
    cached: 0,
    failed: 0,
    errors: [] as string[],
    failedSymbols: [] as string[],
  };
  let keysLength = 0;
  let cacheMs = 0;

  if (fanOutReq.refreshCache) {
    const cacheStarted = Date.now();
    const keys = plan.keys as SymbolKey[];
    keysLength = keys.length;
    // price_cache stores EUR marks, so the cost guard compares in EUR here.
    const instrumentByKey = await buildQuoteHintsFromPlan(
      plan,
      DEFAULT_PORTFOLIO_BASE,
    );
    cacheResult = await withServiceDb((serviceDb) =>
      refreshPriceCacheForSymbols(serviceDb, keys, creds, instrumentByKey),
    );
    // Cleanup: drop shared coin rows that no allowlist id backs (written from
    // a household's own id before this fix) or whose tag names another id.
    try {
      const purged = await purgeUnverifiedSharedCoinCacheRows();
      if (purged > 0) {
        logger.info("prices.refresh.unverified_coin_rows_purged", { purged });
      }
    } catch (err) {
      logger.warn("prices.refresh.unverified_coin_purge_failed", {
        message: err instanceof Error ? err.message : String(err),
      });
    }
    await refreshFxRates([
      ...fxPairsTowardBase(DEFAULT_PORTFOLIO_BASE),
      ...fxPairsTowardBase("USD"),
      ...fxPairsTowardBase("BTC"),
    ]);
    cacheMs = Date.now() - cacheStarted;
  } else {
    const allKeys = await listDistinctFleetSymbols();
    keysLength = allKeys.length;
  }

  const selectedSet = new Set(selected);
  const householdCoinMarks = await fetchHouseholdCoinMarks(
    plan.householdCoins.filter(
      (r) => r.userId != null && selectedSet.has(r.userId),
    ),
    creds,
  );

  const results: PriceRefreshResult[] = [];
  const fetchedAt = new Date().toISOString();
  const applyStarted = Date.now();
  let incomplete = false;
  let nextCursor: string | null = null;

  for (const userId of selected) {
    if (
      results.length > 0 &&
      shouldStopForBudget(applyStarted, fanOutReq.applyBudgetMs, Date.now())
    ) {
      incomplete = true;
      nextCursor = userId;
      break;
    }
    try {
      const { applied, snapshot } = await withCronTenantDb(
        userId,
        async (db) => {
          const baseCurrency = await loadPortfolioBaseCurrency(db, userId);
          const applied = await applyPricesToUserHoldings(
            db,
            userId,
            baseCurrency,
            householdCoinMarks,
          );
          const snapshot = await upsertAumSnapshot(db, userId, {
            totalAum: applied.totalAum,
            totalCost: applied.totalCost,
            btcWeightPct: applied.btcWeightPct,
            cashAum: applied.cashAum,
            investedAum: applied.investedAum,
            statementAum: applied.statementAum,
            positionCount: applied.positionCount,
          });
          return { applied, snapshot };
        },
      );

      results.push({
        userId,
        symbolsRequested: keysLength,
        symbolsFetched: cacheResult.fetched,
        symbolsCached: cacheResult.cached,
        symbolsFailed: cacheResult.failed,
        holdingsUpdated: applied.holdingsUpdated,
        totalAum: applied.totalAum,
        dayChange: snapshot.dayChange,
        dayChangePct: snapshot.dayChangePct,
        btcWeightPct: applied.btcWeightPct,
        fetchedAt,
        errors: cacheResult.errors,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Fleet refresh failed";
      logger.error("prices.refresh.user_failed", { userId, message });
      results.push({
        userId,
        symbolsRequested: keysLength,
        symbolsFetched: cacheResult.fetched,
        symbolsCached: cacheResult.cached,
        symbolsFailed: cacheResult.failed,
        holdingsUpdated: 0,
        totalAum: 0,
        dayChange: 0,
        dayChangePct: 0,
        btcWeightPct: 0,
        fetchedAt,
        errors: [
          ...cacheResult.errors,
          `${PRICE_REFRESH_USER_APPLY_ERROR_PREFIX} ${message}`,
        ],
      });
    }
  }

  const fanOut = emptyFanOutSummary(
    fanOutReq,
    distinctUsers.length,
    selected.length,
  );
  fanOut.usersProcessed = results.length;
  fanOut.incomplete = incomplete;
  fanOut.nextCursor = nextCursor;
  fanOut.cacheRefreshed = fanOutReq.refreshCache;

  return {
    results,
    fanOut,
    cacheMs,
    applyMs: Date.now() - applyStarted,
    cache: {
      keys: fanOutReq.refreshCache ? keysLength : 0,
      fetched: cacheResult.fetched,
      cached: cacheResult.cached,
      failed: cacheResult.failed,
      ...capAuditFailedSymbols(cacheResult.failedSymbols),
    },
  };
}

import "server-only";

import { and, eq, inArray } from "drizzle-orm";
import { isBtcSymbol } from "@/lib/captain/bridge/treasury-shared";
import { fxCashWalletAccountIdsForUser } from "@/lib/captain/budget/budget-cash-fx-snapshot";
import { getFxRatesToBase } from "@/lib/captain/fx/fx-service";
import { DEFAULT_PORTFOLIO_BASE } from "@/lib/captain/fx/fx-shared";
import { fetchCoinGeckoPrices } from "@/lib/captain/pricing/coingecko-client";
import {
  COIN_PRICE_ASSET_CLASS,
  type HoldingPricingRoute,
  type HouseholdCoinRequest,
  resolveHoldingPricingRoute,
  selectCacheRowForPricingRoute,
} from "@/lib/captain/pricing/crypto-pricing-route-shared";
import { getUserInstrumentsBySymbols } from "@/lib/captain/pricing/instruments";
import { markHoldingToMarket } from "@/lib/captain/pricing/mark-to-market-shared";
import {
  eurCloseForPriceHistory,
  nativePriceFromCacheRow,
  priceApplyFxCurrencies,
} from "@/lib/captain/pricing/price-cache-native-shared";
import { recordTodayClose } from "@/lib/captain/pricing/price-history-service";
import {
  priceHistoryStorageSymbol,
  resolveHoldingPriceCache,
  uniquePriceFeedLookupSymbols,
} from "@/lib/captain/pricing/price-lookup-shared";
import { shouldRejectCachedMarkForHolding } from "@/lib/captain/pricing/price-mark-plausibility-shared";
import {
  type AssetClass,
  dec,
  num,
  symbolKey,
} from "@/lib/captain/pricing/price-service-shared";
import { isPriceMarkWithinAttention } from "@/lib/captain/pricing/price-ttl-shared";
import type { ResolvedPricingCredentials } from "@/lib/captain/pricing/pricing-credentials";
import {
  isSharedRowFetchedAfterFix,
  isValidSharedPrice,
  SHARED_PRICE_TRUSTED_SINCE_MS,
} from "@/lib/captain/pricing/shared-price-guard-shared";
import {
  XBT_FORK_BOOK_SYMBOL,
  XBT_MARK_MAX_EUR,
} from "@/lib/captain/pricing/xbt-live-shared";
import {
  loadStatementSleeveTotalInputs,
  statementSleeveSnapshotTotals,
} from "@/lib/captain/statements/statement-query";
import type { CaptainDb } from "@/lib/db";
import {
  accounts,
  etoroConnectConnections,
  holdings,
  priceCache,
} from "@/lib/db/domain-schema";
import { logger } from "@/lib/logger";

export type HouseholdCoinMark = { priceEur: number; changePct: number | null };

/**
 * Quotes for household-scoped coins (a user's own CoinGecko id). Keyed by id.
 * The result only ever reaches that household's holdings (apply); it is never
 * written to price_cache or price_history.
 */
export async function fetchHouseholdCoinMarks(
  requests: readonly HouseholdCoinRequest[],
  creds: ResolvedPricingCredentials,
): Promise<Map<string, HouseholdCoinMark>> {
  const out = new Map<string, HouseholdCoinMark>();
  const ids = [...new Set(requests.map((r) => r.coingeckoId))];
  if (!ids.length) return out;
  try {
    const quotes = await fetchCoinGeckoPrices(
      ids,
      creds.coingeckoApiKey,
      new Map(ids.map((id) => [id, id])),
    );
    for (const id of ids) {
      const quote = quotes.get(id);
      if (!quote || !isValidSharedPrice(quote.priceEur)) continue;
      out.set(id, { priceEur: quote.priceEur, changePct: quote.changePct });
    }
  } catch (err) {
    logger.warn("prices.refresh.household_coins_failed", {
      message: err instanceof Error ? err.message : String(err),
      ids: ids.length,
    });
  }
  return out;
}

/** Active eToro Read-key accounts. Connect does not rename the depot. */
export async function loadEtoroConnectedAccountIds(
  db: CaptainDb,
  accountIds: string[],
): Promise<Set<string>> {
  if (!accountIds.length) return new Set();
  const rows = await db
    .select({ accountId: etoroConnectConnections.accountId })
    .from(etoroConnectConnections)
    .where(
      and(
        inArray(etoroConnectConnections.accountId, accountIds),
        eq(etoroConnectConnections.status, "active"),
      ),
    );
  return new Set(rows.map((row) => row.accountId));
}

/** Pricing route per holding id (account type + eToro label + instrument id). */
async function loadHoldingPricingRoutes(
  db: CaptainDb,
  rows: Array<typeof holdings.$inferSelect>,
  instruments: Map<
    string,
    {
      coingeckoId?: string | null;
      isin?: string | null;
      pricingTicker?: string | null;
    }
  >,
): Promise<Map<string, HoldingPricingRoute>> {
  const accountIds = [...new Set(rows.map((r) => r.accountId))];
  const accountRows = accountIds.length
    ? await db
        .select({
          id: accounts.id,
          accountType: accounts.accountType,
          name: accounts.name,
          institutionName: accounts.institutionName,
        })
        .from(accounts)
        .where(inArray(accounts.id, accountIds))
    : [];
  const accountById = new Map(accountRows.map((a) => [a.id, a]));
  const etoroAccountIds = await loadEtoroConnectedAccountIds(db, accountIds);
  const routes = new Map<string, HoldingPricingRoute>();
  for (const row of rows) {
    const account = accountById.get(row.accountId);
    routes.set(
      row.id,
      resolveHoldingPricingRoute({
        symbol: row.symbol,
        assetClass: String(row.assetClass),
        accountType: account?.accountType ?? null,
        accountName: account?.name ?? null,
        institutionName: account?.institutionName ?? null,
        instrumentCoingeckoId: instruments.get(row.symbol)?.coingeckoId ?? null,
        instrumentIsin: instruments.get(row.symbol)?.isin ?? null,
        pricingTicker: instruments.get(row.symbol)?.pricingTicker ?? null,
        etoroConnected: etoroAccountIds.has(row.accountId),
      }),
    );
  }
  return routes;
}

export async function applyPricesToUserHoldings(
  db: CaptainDb,
  userId: string,
  baseCurrency: string = DEFAULT_PORTFOLIO_BASE,
  /** Household-scoped coin quotes by CoinGecko id (this refresh only). */
  householdCoinMarks?: ReadonlyMap<string, HouseholdCoinMark>,
): Promise<{
  holdingsUpdated: number;
  totalAum: number;
  totalCost: number;
  btcWeightPct: number;
  cashAum: number;
  investedAum: number;
  statementAum: number;
  positionCount: number;
}> {
  const [rawRows, statementSleeveInputs] = await Promise.all([
    db.select().from(holdings).where(eq(holdings.userId, userId)),
    loadStatementSleeveTotalInputs(db, [userId]),
  ]);
  const rows = rawRows.sort((a, b) => a.id.localeCompare(b.id));

  if (!rows.length && !statementSleeveInputs.length) {
    return {
      holdingsUpdated: 0,
      totalAum: 0,
      totalCost: 0,
      btcWeightPct: 0,
      cashAum: 0,
      investedAum: 0,
      statementAum: 0,
      positionCount: 0,
    };
  }

  const symbols = [...new Set(rows.map((r) => r.symbol))];
  const instruments = symbols.length
    ? await getUserInstrumentsBySymbols(db, userId, symbols)
    : new Map();
  const pricingRouteByHoldingId = rows.length
    ? await loadHoldingPricingRoutes(db, rows, instruments)
    : new Map();
  const lookupSymbols = uniquePriceFeedLookupSymbols(
    rows.map((r) => ({
      symbol: r.symbol,
      assetClass: String(r.assetClass),
      pricingTicker: instruments.get(r.symbol)?.pricingTicker ?? null,
    })),
  );
  const prices = lookupSymbols.length
    ? await db
        .select()
        .from(priceCache)
        .where(inArray(priceCache.symbol, lookupSymbols))
    : [];

  const priceMap = new Map(
    prices.map((p) => [
      symbolKey({
        symbol: p.symbol,
        assetClass: p.assetClass as AssetClass,
      }),
      p,
    ]),
  );

  // Include the cache currencies (EUR): without them a non-EUR base user with
  // no EUR holding would read EUR cache prices as base (missing rate ≠ 1).
  const currencies = priceApplyFxCurrencies(
    [
      ...rows.map((r) => String(r.currency ?? baseCurrency)),
      ...statementSleeveInputs.map((s) => String(s.currency ?? baseCurrency)),
    ],
    prices.map((p) => String(p.currency)),
  );
  const fxToBase = await getFxRatesToBase(currencies, baseCurrency, undefined, {
    bookableOnly: true,
  });

  const marked: Array<{
    id: string;
    accountId: string;
    /** EUR close for the shared price_history, or null to skip. */
    historyClose: number | null;
    lastPriceNative: number;
    lastPrice: number;
    marketValue: number;
    costBasis: number | null;
    unrealizedPnl: number | null;
    unrealizedPct: number | null;
    assetClass: AssetClass;
    symbol: string;
    pricingTicker: string | null;
    /**
     * No usable mark (coin with no verified feed, or only a pre-fix shared
     * row): keep last value + timestamp, no history.
     */
    priceUnavailable: boolean;
    /** No bookable FX: keep the stored mark and leave the row unwritten. */
    skipWrite: boolean;
  }> = [];

  for (const row of rows) {
    const qty = num(row.quantity) ?? 0;
    const avgCost = num(row.avgCost);
    const assetClass = row.assetClass as AssetClass;
    const currency = String(row.currency ?? baseCurrency).toUpperCase();
    const base = baseCurrency.toUpperCase();
    const fxRate = currency === base ? 1 : fxToBase.get(currency);
    const instrument = instruments.get(row.symbol);
    if (instrument?.quoteMode === "statement") {
      marked.push({
        id: row.id,
        accountId: row.accountId,
        historyClose: null,
        lastPriceNative: num(row.lastPriceNative) ?? 0,
        lastPrice: num(row.lastPrice) ?? 0,
        marketValue: num(row.marketValue) ?? 0,
        costBasis: num(row.costBasis),
        unrealizedPnl: num(row.unrealizedPnl),
        unrealizedPct: num(row.unrealizedPct),
        assetClass,
        symbol: row.symbol,
        pricingTicker: instrument.pricingTicker ?? null,
        priceUnavailable: false,
        skipWrite: true,
      });
      continue;
    }
    if (fxRate == null || !Number.isFinite(fxRate) || fxRate <= 0) {
      // Fallback and missing rates stay out of the book. The snapshot still
      // counts the last stored market value so the position is not dropped.
      marked.push({
        id: row.id,
        accountId: row.accountId,
        historyClose: null,
        lastPriceNative: num(row.lastPriceNative) ?? 0,
        lastPrice: num(row.lastPrice) ?? 0,
        marketValue: num(row.marketValue) ?? 0,
        costBasis: num(row.costBasis),
        unrealizedPnl: num(row.unrealizedPnl),
        unrealizedPct: num(row.unrealizedPct),
        assetClass,
        symbol: row.symbol,
        pricingTicker: instrument?.pricingTicker ?? null,
        priceUnavailable: true,
        skipWrite: true,
      });
      continue;
    }
    const pricingRoute: HoldingPricingRoute = pricingRouteByHoldingId.get(
      row.id,
    ) ?? { kind: "stock" };
    // Household-scoped coin (the user's own CoinGecko id): its mark comes from
    // this refresh's in-memory quote, never from (or into) a shared row.
    const householdMark =
      pricingRoute.kind === "coin" && pricingRoute.scope === "household"
        ? householdCoinMarks?.get(pricingRoute.coingeckoId)
        : undefined;
    const householdRow: typeof priceCache.$inferSelect | undefined =
      householdMark
        ? {
            symbol: row.symbol,
            assetClass: COIN_PRICE_ASSET_CLASS,
            price: dec(householdMark.priceEur),
            currency: "EUR",
            changePct:
              householdMark.changePct != null
                ? dec(householdMark.changePct, 4)
                : null,
            volume: null,
            source: "coingecko_household",
            marketTime: null,
            fetchedAt: new Date(),
          }
        : undefined;
    // Guard: a coin never takes a stock mark, a stock never takes a coin mark,
    // a shared coin only takes a row tagged with its allowlist id, and a coin
    // with no usable mark keeps its last value.
    const sharedSelected = selectCacheRowForPricingRoute({
      route: pricingRoute,
      symbol: row.symbol,
      cacheRowsByKey: priceMap,
      resolveStockRow: () =>
        resolveHoldingPriceCache(
          priceMap,
          {
            symbol: row.symbol,
            assetClass,
            pricingTicker: instrument?.pricingTicker ?? null,
          },
          instrument
            ? {
                assetClass: instrument.assetClass,
                pricingTicker: instrument.pricingTicker,
              }
            : null,
        ),
    });
    // A shared row written before the S0 fix deploy may be poisoned (its
    // refetch was rejected or failed): never serve it as a live mark. The
    // holding keeps its last value and its old timestamp (feed attention)
    // until a post-fix quote lands.
    const sharedRowPreFix =
      sharedSelected != null &&
      assetClass !== "cash" &&
      !isSharedRowFetchedAfterFix(sharedSelected.fetchedAt);
    if (sharedRowPreFix) {
      logger.warn("prices.apply.pre_fix_shared_row_skipped", {
        userId,
        symbol: row.symbol,
        cacheSymbol: sharedSelected.symbol,
        assetClass: sharedSelected.assetClass,
        fetchedAt: sharedSelected.fetchedAt,
      });
    }
    const sharedCached = sharedRowPreFix ? undefined : sharedSelected;
    const cached = householdRow ?? sharedCached;
    let nativePrice = cached
      ? nativePriceFromCacheRow({
          price: num(cached.price),
          cacheCurrency: String(cached.currency),
          holdingCurrency: currency,
          baseCurrency,
          fxToBase,
        })
      : null;
    const storedLastNative = num(row.lastPriceNative);
    const storedLast = num(row.lastPrice);
    // A shared row written after the fix cutoff and < 30 min old. Only such a
    // row (or this run's household quote) counts as a live mark.
    const sharedFresh =
      !householdRow &&
      sharedCached != null &&
      isPriceMarkWithinAttention(sharedCached.fetchedAt);
    // R1, limited: a holding whose last stamp is missing or predates the
    // trust cutoff must not veto a trusted fresh shared mark forever when it
    // also has no avg cost. A newer stamp keeps the 10× check, so a routing
    // miss cannot land on a holding that was priced after the fix.
    const hasAvgCost = avgCost != null && avgCost > 0;
    const storedLastPredatesCutoff = storedLastPredatesTrustCutoff(
      row.priceUpdatedAt,
    );
    const guardStoredLast =
      sharedFresh && !hasAvgCost && storedLastPredatesCutoff
        ? null
        : storedLastNative;
    // Native-unit guard only: avg_cost + last_price_native share holding ccy.
    // Do not fall back to EUR lastPrice (would mix units on USD/JPY books).
    // An XBT* opening is often booked at 1 EUR. That book cost is not a
    // market reference. A fresh shared xbt.live row at or under the 5_000 EUR
    // cap already passed the Bitcoin-mislabel guard, so the 10× band must not
    // drop it. A stale row, or a mark above the cap, still goes through the band.
    const xbtLiveBook =
      pricingRoute.kind === "xbt_live" &&
      sharedFresh &&
      nativePrice != null &&
      nativePrice > 0 &&
      nativePrice <= XBT_MARK_MAX_EUR;
    if (
      !xbtLiveBook &&
      shouldRejectCachedMarkForHolding({
        cachedPriceNative: nativePrice,
        storedLastPriceNative: guardStoredLast,
        avgCostNative: avgCost,
      })
    ) {
      logger.warn("prices.apply.implausible_cache_skipped", {
        userId,
        symbol: row.symbol,
        assetClass,
        currency,
        cachedPriceNative: nativePrice,
        storedLastPriceNative: storedLastNative,
        avgCostNative: avgCost,
      });
      if (pricingRoute.kind === "xbt_live") {
        logger.warn("pricing.xbt_live.mark_skipped", { reason: "rejected" });
      }
      // Keep the holding on its last good mark / avg-cost path instead of
      // stamping a global bad cache row onto this tenant.
      nativePrice = null;
    }

    const liveMarkApplied =
      nativePrice != null && (householdRow != null || sharedFresh);
    const priceFeedExempt = assetClass === "cash" || assetClass === "other";

    const mtm = markHoldingToMarket({
      quantity: qty,
      avgCost,
      costBasisBase: num(row.costBasisBase),
      assetClass,
      currency,
      fxRate,
      cachedPriceNative: nativePrice,
      storedLastPriceNative: storedLastNative,
      storedLastPrice: storedLast,
      storedMarketValue: num(row.marketValue),
    });

    // Shared price_history is EUR with no user column: record the applied
    // EUR shared cache mark only, and only under the key of the row it came
    // from (never this user's base price, a stale mark, a household-scoped
    // coin quote, or a listing quote spliced onto a book-symbol tape).
    // Cash: only the par value 1 (EUR cash, EUR base). A cash mark is the
    // household's own avg cost, so any other value is user data.
    const historyAssetClass =
      pricingRoute.kind === "coin" || pricingRoute.kind === "xbt_live"
        ? COIN_PRICE_ASSET_CLASS
        : assetClass;
    const historyPricingTicker =
      pricingRoute.kind === "coin" || pricingRoute.kind === "xbt_live"
        ? null
        : (instrument?.pricingTicker ?? null);
    const historySymbol =
      pricingRoute.kind === "xbt_live" ? XBT_FORK_BOOK_SYMBOL : row.symbol;
    const historyStorageSymbol = priceHistoryStorageSymbol({
      symbol: historySymbol,
      assetClass: historyAssetClass,
      pricingTicker: historyPricingTicker,
    });
    // Only a recent shared row (< 30 min, PRICE_MARK_ATTENTION_MS) feeds the
    // shared tape: a stale or held row is never re-recorded as today's close.
    const historyFromSharedRow =
      sharedCached != null &&
      !householdRow &&
      isPriceMarkWithinAttention(sharedCached.fetchedAt) &&
      String(sharedCached.symbol).trim().toUpperCase() ===
        historyStorageSymbol.trim().toUpperCase();
    // xbt.live days are the finalized reference date, not Berlin "today".
    // Stamping today with the previous reference blocks that day forever.
    const historyClose =
      pricingRoute.kind === "xbt_live"
        ? null
        : assetClass === "cash"
          ? baseCurrency.toUpperCase() === "EUR" &&
            currency === "EUR" &&
            Math.abs(mtm.lastPrice - 1) < 1e-9
            ? 1
            : null
          : historyFromSharedRow
            ? eurCloseForPriceHistory({
                cachePrice: num(sharedCached.price),
                cacheCurrency: sharedCached.currency,
                markApplied: nativePrice != null,
              })
            : null;

    marked.push({
      id: row.id,
      accountId: row.accountId,
      historyClose,
      lastPriceNative: mtm.lastPriceNative,
      lastPrice: mtm.lastPrice,
      marketValue: mtm.marketValue,
      costBasis: mtm.costBasis,
      unrealizedPnl: mtm.unrealizedPnl,
      unrealizedPct: mtm.unrealizedPct,
      // Coin marks keep to the coin namespace (`ATOM:bitcoin`), so a coin's
      // close never lands in a same-ticker stock's shared history.
      assetClass: historyAssetClass,
      symbol: historySymbol,
      pricingTicker: historyPricingTicker,
      // F-NEW-1: the timestamp is bumped (and history written) ONLY when a
      // live mark was applied: this run's household quote, or a shared row
      // < 30 min old that passed the holding guard. No row, an old row, a
      // pre-fix row, a guard reject, no verified id, or a household id with
      // no quote → keep the last value AND its timestamp (UI: stale / needs
      // feed, never "live"). Cash / other have no feed (status "na").
      priceUnavailable:
        (!priceFeedExempt && !liveMarkApplied) ||
        sharedRowPreFix ||
        pricingRoute.kind === "coin_unavailable" ||
        (pricingRoute.kind === "xbt_live" && !sharedCached) ||
        (pricingRoute.kind === "coin" &&
          pricingRoute.scope === "household" &&
          !householdMark),
      skipWrite: false,
    });
  }

  // Portemonnaie S5 (D4): FX Portemonnaie wallets are not counted in the
  // stored totals (holdings are still marked). Flag off: nothing excluded.
  const fxWallets = await fxCashWalletAccountIdsForUser(db, userId);
  const counted =
    fxWallets.size === 0
      ? marked
      : marked.filter((r) => !fxWallets.has(r.accountId));
  const sleeveSnapshot = statementSleeveSnapshotTotals(
    statementSleeveInputs,
    baseCurrency,
    fxToBase,
  );
  const marketAum = counted.reduce((s, r) => s + r.marketValue, 0);
  const statementAum = sleeveSnapshot.valueBase;
  const totalAum = marketAum + statementAum;
  const totalCost =
    counted.reduce((s, r) => s + (r.costBasis ?? 0), 0) +
    sleeveSnapshot.costBase;
  const cashAum = counted
    .filter((r) => r.assetClass === "cash")
    .reduce((s, r) => s + r.marketValue, 0);
  const investedAum = marketAum - cashAum;
  const positionCount =
    counted.filter((r) => r.assetClass !== "cash" && r.marketValue > 0).length +
    sleeveSnapshot.count;
  const btcValue = counted
    .filter((r) => isBtcSymbol(r.symbol))
    .reduce((s, r) => s + r.marketValue, 0);
  const btcWeightPct = totalAum > 0 ? (btcValue / totalAum) * 100 : 0;

  const now = new Date();

  // Performance: perform updates in parallel instead of sequential awaits.
  // recordTodayClose (price history appends) are also parallelized.
  const updatePromises: Promise<unknown>[] = [];
  const historyPromises: Promise<unknown>[] = [];

  let holdingsWritten = 0;
  for (const row of marked) {
    if (row.skipWrite) continue;
    holdingsWritten += 1;
    const weightPct = totalAum > 0 ? (row.marketValue / totalAum) * 100 : 0;

    updatePromises.push(
      db
        .update(holdings)
        .set({
          costBasis: row.costBasis != null ? dec(row.costBasis, 2) : null,
          costBasisBase: row.costBasis != null ? dec(row.costBasis, 2) : null,
          lastPriceNative: dec(row.lastPriceNative),
          lastPrice: dec(row.lastPrice),
          marketValue: dec(row.marketValue, 2),
          unrealizedPnl:
            row.unrealizedPnl != null ? dec(row.unrealizedPnl, 2) : null,
          unrealizedPct:
            row.unrealizedPct != null ? dec(row.unrealizedPct, 4) : null,
          weightPct: dec(weightPct, 4),
          // No feed: keep the old timestamp so the mark never looks live.
          ...(row.priceUnavailable ? {} : { priceUpdatedAt: now }),
          updatedAt: now,
        })
        .where(eq(holdings.id, row.id)),
    );
    if (row.priceUnavailable) continue;

    if (isValidSharedPrice(row.historyClose)) {
      historyPromises.push(
        recordTodayClose(
          {
            symbol: row.symbol,
            assetClass: row.assetClass,
            pricingTicker: row.pricingTicker,
          },
          row.historyClose,
        ),
      );
    }
  }

  await Promise.all(updatePromises);
  // History appends can run after (or in parallel); they are side-effect writes.
  await Promise.all(historyPromises);

  return {
    holdingsUpdated: holdingsWritten,
    totalAum,
    totalCost,
    btcWeightPct,
    cashAum,
    investedAum,
    statementAum,
    positionCount,
  };
}

/**
 * A stored last price may skip the 10× check only when its stamp is missing
 * or older than the S0 trust cutoff. A stamp at or after the cutoff keeps
 * the check.
 */
export function storedLastPredatesTrustCutoff(
  priceUpdatedAt: Date | string | null | undefined,
): boolean {
  if (priceUpdatedAt == null) return true;
  const ms =
    priceUpdatedAt instanceof Date
      ? priceUpdatedAt.getTime()
      : Date.parse(String(priceUpdatedAt));
  return !Number.isFinite(ms) || ms < SHARED_PRICE_TRUSTED_SINCE_MS;
}

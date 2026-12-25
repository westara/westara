import "server-only";

import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { unstable_cache } from "next/cache";
import { accountTypeAccentColor } from "@/lib/captain/accounts/accounts-settings-shared";
import { notClearedHashedTwinClause } from "@/lib/captain/budget/budget-transactions-visibility";
import { loadBookingCashFleet } from "@/lib/captain/fleet/booking-cash-fleet";
import {
  applyHeldCashBalances,
  bookingCashActualCountsTowardBalance,
} from "@/lib/captain/fleet/booking-cash-fleet-shared";
import {
  buildAnchoredCashBalanceHistory,
  buildCashBalanceHistory,
  CASH_BALANCE_HISTORY_DAYS,
  type CashActualDelta,
  type CashBalancePoint,
  latestCashOpening,
  logbookCashHistoryIsSnapshotOnly,
} from "@/lib/captain/fleet/fleet-cash-balance-history-shared";
import {
  buildFleetConsolidationHint,
  openingBalanceHashAccountId,
  parseConsolidatedAccountIds,
} from "@/lib/captain/fleet/fleet-consolidation-shared";
import {
  buildFleetDayChangeBySymbol,
  fleetHoldingDayChangePct,
} from "@/lib/captain/fleet/fleet-day-change-shared";
import { collectActiveFxPairs } from "@/lib/captain/fleet/fleet-fx-pairs-shared";
import { computeSharePnl } from "@/lib/captain/fleet/fleet-holdings-shared";
import {
  POSITION_CHART_EVENT_TYPES,
  POSITION_CHART_WEEKEND_SNAP_DAYS,
  POSITION_SHEET_CHART_EVENT_FETCH,
  shiftIsoDate,
} from "@/lib/captain/fleet/fleet-position-chart-overlay-shared";
import {
  buildFleetReconcile,
  fleetInstrumentLookupKey,
  fleetPositionKey,
} from "@/lib/captain/fleet/fleet-reconcile-shared";
import type { FleetAccount, FleetRow } from "@/lib/captain/fleet/fleet-shared";
import {
  computeFleetTotals,
  resolveFleetRowAsOfDate,
} from "@/lib/captain/fleet/fleet-shared";
import { POSITION_QTY_EPSILON } from "@/lib/captain/fleet/holdings-from-logbook-shared";
import { getSparklineClosesForInstruments } from "@/lib/captain/fleet/sparkline-history";
import { sparklineInstrumentKey } from "@/lib/captain/fleet/sparkline-shared";
import { refreshActorXbtMarkIfNeeded } from "@/lib/captain/fleet/xbt-fleet-refresh";
import { classifyHoldingBucket } from "@/lib/captain/holdings/holding-bucket-shared";
import {
  calculatePortfolioSummary,
  fleetRowsToHoldingInputs,
} from "@/lib/captain/portfolio/calculations";
import { applyHoldingFx } from "@/lib/captain/portfolio/calculations-shared";
import { isHoldingPriceUnavailable } from "@/lib/captain/pricing/crypto-pricing-route-shared";
import { loadFleetDemoPriceBook } from "@/lib/captain/pricing/demo-price-freshness";
import { resolveFleetHoldingPrice } from "@/lib/captain/pricing/demo-price-freshness-shared";
import { priceFeedInstrumentPresent } from "@/lib/captain/pricing/instrument-feed-status-shared";
import { computePriceFeedStatus } from "@/lib/captain/pricing/instrument-shared";
import {
  getUserInstrumentsBySymbolsForUserIds,
  listUserInstruments,
} from "@/lib/captain/pricing/instruments";
import { summarizeMarketFreshnessForLocale } from "@/lib/captain/pricing/market-freshness-copy-server";
import {
  dropPreBreakPriceHistory,
  priceHistoryLookupSymbols,
  uniquePriceFeedLookupSymbols,
} from "@/lib/captain/pricing/price-lookup-shared";
import { getCaptainProfile } from "@/lib/captain/profile";
import {
  getLastCashActivityDatesByPositionForUserIds,
  getLastPurchaseDatesByPositionForUserIds,
  getLogbookNetQuantitiesByPositionForUserIds,
} from "@/lib/captain/reports/logbook";
import { type CaptainDb, withServiceDb, withUserDb } from "@/lib/db";
import {
  accounts,
  btcWatchConnections,
  budgetTransactions,
  etoroConnectConnections,
  holdings,
  momentumSignals,
  priceCache,
  priceHistory,
  transactions,
} from "@/lib/db/domain-schema";
import {
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import {
  type HouseholdPersonFilter,
  parseHouseholdPersonFilter,
  serializeHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import type { CaptainLocale } from "@/lib/i18n/config";
import { resolveRequestLocale } from "@/lib/i18n/resolve-locale";

export type {
  FleetAccount,
  FleetMomentum,
  FleetRow,
  FleetTotals,
} from "@/lib/captain/fleet/fleet-shared";
export { computeMomentumAvg } from "@/lib/captain/fleet/fleet-shared";

export type PriceHistoryPoint = {
  date: string;
  close: number;
};

function num(value: string | number | null | undefined): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

export async function getFleetAccounts(
  userId: string,
): Promise<FleetAccount[]> {
  const rows = await withUserDb(userId, (db) =>
    db
      .select({
        id: accounts.id,
        name: accounts.name,
        color: accounts.color,
        accountType: accounts.accountType,
        nativeCurrency: accounts.nativeCurrency,
        network: accounts.network,
        ownerLabel: accounts.ownerLabel,
        institutionName: accounts.institutionName,
        ibanLast4: accounts.ibanLast4,
        savingsAccount: accounts.savingsAccount,
        statementBook: accounts.statementBook,
      })
      .from(accounts)
      .where(and(eq(accounts.userId, userId), eq(accounts.isActive, true)))
      .orderBy(accounts.sortOrder, accounts.name),
  );
  return rows.map((row) => ({
    ...row,
    color: accountTypeAccentColor(row.accountType),
  }));
}

export async function getFleetAccountsForLedger(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<FleetAccount[]> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return [];
  const rows = await withHouseholdLedgerDb(scope, (db) =>
    db
      .select({
        id: accounts.id,
        name: accounts.name,
        color: accounts.color,
        accountType: accounts.accountType,
        nativeCurrency: accounts.nativeCurrency,
        network: accounts.network,
        ownerLabel: accounts.ownerLabel,
        institutionName: accounts.institutionName,
        ibanLast4: accounts.ibanLast4,
        savingsAccount: accounts.savingsAccount,
        statementBook: accounts.statementBook,
      })
      .from(accounts)
      .where(
        and(
          ledgerUserIdPredicate(accounts.userId, scope.filterUserIds),
          eq(accounts.isActive, true),
        ),
      )
      .orderBy(accounts.sortOrder, accounts.name),
  );
  return rows.map((row) => ({
    ...row,
    color: accountTypeAccentColor(row.accountType),
  }));
}

export async function getFleetRows(userId: string): Promise<FleetRow[]> {
  await refreshActorXbtMarkIfNeeded(userId);
  return withUserDb(userId, (db) => loadFleetRowsFromDb(db, userId));
}

export async function loadFleetRowsFromDb(
  db: CaptainDb,
  userId: string,
): Promise<FleetRow[]> {
  return loadFleetRowsFromDbForUserIds(db, [userId]);
}

/** One holdings query for Me or All. Overlay (logbook, instruments) stays per owner. */
export async function loadFleetRowsFromDbForUserIds(
  db: CaptainDb,
  userIds: readonly string[],
): Promise<FleetRow[]> {
  if (userIds.length === 0) return [];
  // Performance: scope expensive full logbook replay to only symbols that are
  // currently held (instead of all historical transactions for the user).
  // This dramatically reduces data volume for captains with long history.
  const currentSymbolRows = await db
    .selectDistinct({ symbol: holdings.symbol })
    .from(holdings)
    .where(ledgerUserIdPredicate(holdings.userId, userIds));
  const currentSymbols = currentSymbolRows.map((r) => r.symbol);

  const [
    logbookByPosition,
    lastPurchaseByPosition,
    lastCashActivityByPosition,
  ] = await Promise.all([
    getLogbookNetQuantitiesByPositionForUserIds(userIds, currentSymbols, db),
    getLastPurchaseDatesByPositionForUserIds(userIds, currentSymbols, db),
    getLastCashActivityDatesByPositionForUserIds(userIds, currentSymbols, db),
  ]);

  const txData = await (async () => {
    const holdingRows = await db
      .select({
        userId: holdings.userId,
        id: holdings.id,
        symbol: holdings.symbol,
        name: holdings.name,
        accountId: holdings.accountId,
        accountName: accounts.name,
        accountColor: accounts.color,
        accountType: accounts.accountType,
        institutionName: accounts.institutionName,
        ownerLabel: accounts.ownerLabel,
        assetClass: holdings.assetClass,
        currency: holdings.currency,
        lastPriceNative: holdings.lastPriceNative,
        costBasisBase: holdings.costBasisBase,
        quantity: holdings.quantity,
        avgCost: holdings.avgCost,
        costBasis: holdings.costBasis,
        lastPrice: holdings.lastPrice,
        marketValue: holdings.marketValue,
        unrealizedPnl: holdings.unrealizedPnl,
        unrealizedPct: holdings.unrealizedPct,
        weightPct: holdings.weightPct,
        sector: holdings.sector,
        roic: holdings.roic,
        ev: holdings.ev,
        ebitda: holdings.ebitda,
        notes: holdings.notes,
        statementAsOf: holdings.statementAsOf,
        priceUpdatedAt: holdings.priceUpdatedAt,
        holdingScore: holdings.momentumScore,
        holdingSignal: holdings.momentumSignal,
        rsi14: momentumSignals.rsi14,
        macd: momentumSignals.macd,
        macdSignal: momentumSignals.macdSignal,
        strength52w: momentumSignals.strength52w,
        compositeScore: momentumSignals.compositeScore,
        signal: momentumSignals.signal,
      })
      .from(holdings)
      .innerJoin(accounts, eq(holdings.accountId, accounts.id))
      .leftJoin(
        momentumSignals,
        and(
          eq(momentumSignals.userId, holdings.userId),
          eq(momentumSignals.symbol, holdings.symbol),
          eq(momentumSignals.assetClass, holdings.assetClass),
        ),
      )
      .where(ledgerUserIdPredicate(holdings.userId, userIds))
      .orderBy(desc(holdings.marketValue));

    const holdingSymbols = [
      ...new Set(holdingRows.map((row) => row.symbol.trim().toUpperCase())),
    ];
    const holdingAccountIds = [
      ...new Set(holdingRows.map((row) => row.accountId)),
    ];

    const [instruments, obHashRows, watchRows, etoroRows] = await Promise.all([
      getUserInstrumentsBySymbolsForUserIds(
        db,
        userIds,
        holdingRows.map((row) => row.symbol),
      ),
      holdingSymbols.length > 0
        ? db
            .select({
              symbol: transactions.symbol,
              accountId: transactions.accountId,
              importHash: transactions.importHash,
            })
            .from(transactions)
            .where(
              and(
                ledgerUserIdPredicate(transactions.userId, userIds),
                inArray(transactions.symbol, holdingSymbols),
                sql`${transactions.importHash} like 'ob:%'`,
              ),
            )
        : Promise.resolve([]),
      db
        .select({ accountId: btcWatchConnections.accountId })
        .from(btcWatchConnections)
        .where(
          and(
            ledgerUserIdPredicate(btcWatchConnections.userId, userIds),
            inArray(btcWatchConnections.status, ["active", "error"]),
          ),
        ),
      holdingAccountIds.length > 0
        ? db
            .select({ accountId: etoroConnectConnections.accountId })
            .from(etoroConnectConnections)
            .where(
              and(
                ledgerUserIdPredicate(etoroConnectConnections.userId, userIds),
                inArray(etoroConnectConnections.accountId, holdingAccountIds),
                eq(etoroConnectConnections.status, "active"),
              ),
            )
        : Promise.resolve([]),
    ]);

    const priceLookupRefs = holdingRows.map((row) => ({
      symbol: row.symbol,
      assetClass: row.assetClass,
      pricingTicker:
        instruments.get(fleetInstrumentLookupKey(row.userId, row.symbol))
          ?.pricingTicker ?? null,
    }));
    const priceLookupSymbols = uniquePriceFeedLookupSymbols(priceLookupRefs);
    const priceChangeRows =
      priceLookupSymbols.length > 0
        ? await db
            .select({
              symbol: priceCache.symbol,
              assetClass: priceCache.assetClass,
              changePct: priceCache.changePct,
              fetchedAt: priceCache.fetchedAt,
              price: priceCache.price,
              currency: priceCache.currency,
              source: priceCache.source,
            })
            .from(priceCache)
            .where(inArray(priceCache.symbol, priceLookupSymbols))
        : [];
    // Fresh listing marks only. A stale book-symbol row must not occupy the
    // key — that null used to hide the ticker the price actually came from.
    const dayChangeBySymbol = buildFleetDayChangeBySymbol(priceChangeRows);
    const demoBook = await loadFleetDemoPriceBook(db, userIds, priceChangeRows);

    // Reuse account names from the joined holdings rows — avoids extra query.
    const accountNameById = new Map(
      holdingRows.map((row) => [row.accountId, row.accountName]),
    );

    const obHashHintsByPosition = new Map<string, Set<string>>();
    if (obHashRows.length > 0) {
      const holdingAccountByPosition = new Set(
        holdingRows.map((row) => fleetPositionKey(row.accountId, row.symbol)),
      );

      for (const row of obHashRows) {
        const symbol = row.symbol.trim().toUpperCase();
        const positionKey = fleetPositionKey(row.accountId, symbol);
        if (!holdingAccountByPosition.has(positionKey)) continue;

        const hashAccountId = openingBalanceHashAccountId(
          row.importHash,
          symbol,
        );
        if (!hashAccountId || hashAccountId === row.accountId) continue;

        const existing =
          obHashHintsByPosition.get(positionKey) ?? new Set<string>();
        existing.add(hashAccountId);
        obHashHintsByPosition.set(positionKey, existing);
      }
    }

    const btcWatchAccountIds = new Set(watchRows.map((row) => row.accountId));
    const etoroConnectedAccountIds = new Set(
      etoroRows.map((row) => row.accountId),
    );

    return {
      holdingRows,
      instruments,
      dayChangeBySymbol,
      demoBook,
      accountNameById,
      obHashHintsByPosition,
      btcWatchAccountIds,
      etoroConnectedAccountIds,
    };
  })();

  // Service-db work (price history window) outside the tenant tx to keep tx short.
  const sparklineRefs = txData.holdingRows.map((row) => ({
    symbol: row.symbol,
    assetClass: row.assetClass,
    pricingTicker:
      txData.instruments.get(fleetInstrumentLookupKey(row.userId, row.symbol))
        ?.pricingTicker ?? null,
  }));
  const sparklineByInstrument =
    await getSparklineClosesForInstruments(sparklineRefs);

  const fromHoldings = txData.holdingRows
    .map((r) => {
      const quantity = num(r.quantity) ?? 0;
      const logbook = logbookByPosition.get(
        fleetPositionKey(r.accountId, r.symbol),
      ) ?? { netQuantity: 0, eventCount: 0 };
      const instrument = txData.instruments.get(
        fleetInstrumentLookupKey(r.userId, r.symbol),
      );
      // A coin with no verified feed keeps its last value but must never read
      // as live: show "price unavailable".
      const statementQuote = instrument?.quoteMode === "statement";
      const priceUnavailable = statementQuote
        ? false
        : isHoldingPriceUnavailable({
            symbol: r.symbol,
            assetClass: String(r.assetClass),
            accountType: r.accountType,
            accountName: r.accountName,
            institutionName: r.institutionName,
            instrumentCoingeckoId: instrument?.coingeckoId ?? null,
            instrumentIsin: instrument?.isin ?? null,
            pricingTicker: instrument?.pricingTicker ?? null,
            etoroConnected: txData.etoroConnectedAccountIds.has(r.accountId),
          });
      const priced = resolveFleetHoldingPrice({
        demoUserIds: txData.demoBook.demoUserIds,
        statementQuote,
        priceUnavailable,
        quantity,
        row: r,
        instrument: instrument ?? null,
        cacheByKey: txData.demoBook.cacheByKey,
      });
      // avgCost is trade/book currency — pair with native mark (not portfolio-base lastPrice).
      // Fall back to lastPrice only for legacy rows that never stored lastPriceNative.
      const sharePnl = computeSharePnl(
        num(r.avgCost),
        priced.lastPriceNative ?? priced.lastPrice,
      );

      return {
        id: r.id,
        symbol: r.symbol,
        name: r.name,
        accountId: r.accountId,
        accountName: r.accountName,
        accountType: r.accountType,
        accountColor: accountTypeAccentColor(r.accountType),
        hasBtcWatchConnection: txData.btcWatchAccountIds.has(r.accountId),
        ownerLabel: r.ownerLabel,
        assetClass: r.assetClass,
        currency: String(r.currency ?? "EUR")
          .trim()
          .toUpperCase(),
        lastPriceNative: priced.lastPriceNative,
        quantity,
        avgCost: num(r.avgCost),
        costBasis: num(r.costBasis),
        costBasisBase: num(r.costBasisBase),
        lastPrice: priced.lastPrice,
        marketValue: priced.marketValue,
        unrealizedPnl: priced.unrealizedPnl,
        unrealizedPct: priced.unrealizedPct,
        sharePnl,
        lastPurchaseDate: resolveFleetRowAsOfDate({
          assetClass: r.assetClass,
          lastBuyDate:
            lastPurchaseByPosition.get(
              fleetPositionKey(r.accountId, r.symbol),
            ) ?? null,
          lastCashActivityDate:
            lastCashActivityByPosition.get(
              fleetPositionKey(r.accountId, r.symbol),
            ) ?? null,
        }),
        dayChangePct: statementQuote
          ? null
          : fleetHoldingDayChangePct(
              txData.dayChangeBySymbol,
              {
                symbol: r.symbol,
                assetClass: r.assetClass,
                pricingTicker: instrument?.pricingTicker ?? null,
              },
              instrument
                ? {
                    assetClass: instrument.assetClass,
                    pricingTicker: instrument.pricingTicker,
                  }
                : null,
            ),
        weightPct: num(r.weightPct),
        sector: r.sector,
        roic: num(r.roic),
        ev: num(r.ev),
        ebitda: num(r.ebitda),
        notes: r.notes,
        pricingTicker: instrument?.pricingTicker ?? null,
        instrumentIsin: instrument?.isin ?? null,
        instrumentWkn: instrument?.wkn ?? null,
        quoteMode: statementQuote
          ? ("statement" as const)
          : ("market" as const),
        statementAsOf: r.statementAsOf ?? null,
        priceFeedStatus: statementQuote
          ? ("na" as const)
          : priceUnavailable
            ? ("unresolved" as const)
            : computePriceFeedStatus({
                assetClass: r.assetClass,
                hasInstrument: priceFeedInstrumentPresent({
                  symbol: r.symbol,
                  hasUserInstrument: instrument != null,
                }),
                priceUpdatedAt: priced.priceStamp,
                lastPrice: priced.lastPrice,
                pricingTicker: instrument?.pricingTicker ?? null,
              }),
        priceUnavailable,
        priceUpdatedAt: priced.priceUpdatedAt,
        momentum: {
          score: num(r.compositeScore) ?? num(r.holdingScore),
          signal: r.signal ?? r.holdingSignal ?? null,
          rsi14: num(r.rsi14),
          macd: num(r.macd),
          macdSignal: num(r.macdSignal),
          strength52w: num(r.strength52w),
        },
        sparklineCloses:
          sparklineByInstrument.get(
            sparklineInstrumentKey(r.symbol, r.assetClass),
          )?.closes ?? [],
        sparklineDates:
          sparklineByInstrument.get(
            sparklineInstrumentKey(r.symbol, r.assetClass),
          )?.dates ?? [],
        reconcile: buildFleetReconcile({
          fleetQuantity: quantity,
          logbookNetQuantity: logbook.netQuantity,
          eventCount: logbook.eventCount,
        }),
        consolidation: buildFleetConsolidationHint({
          fromAccountIds: [
            ...parseConsolidatedAccountIds(r.notes),
            ...Array.from(
              txData.obHashHintsByPosition.get(
                fleetPositionKey(r.accountId, r.symbol),
              ) ?? [],
            ),
          ].filter((id) => id !== r.accountId),
          accountNameById: txData.accountNameById,
        }),
      };
    })
    .filter((row) => {
      if (Math.abs(row.quantity) <= POSITION_QTY_EPSILON) return false;
      const reconcile = row.reconcile;
      if (
        reconcile &&
        reconcile.eventCount > 0 &&
        Math.abs(reconcile.logbookNetQuantity) <= POSITION_QTY_EPSILON
      ) {
        return false;
      }
      return true;
    });

  const heldCashAccountIds = new Set(
    txData.holdingRows
      // A flat cash holding must not hide the booking-cash fallback.
      // Cards (debt) never count as cash here.
      .filter(
        (row) =>
          classifyHoldingBucket(row) === "cash" &&
          Math.abs(Number(row.quantity) || 0) > POSITION_QTY_EPSILON,
      )
      .map((row) => row.accountId),
  );
  const bookingCash = await loadBookingCashFleet(
    db,
    userIds,
    heldCashAccountIds,
  );
  return [
    ...applyHeldCashBalances(fromHoldings, bookingCash.heldBalances),
    ...bookingCash.rows,
  ];
}

/** Person-owned union: one holdings IN query, overlay keyed by owner. */
export async function getFleetRowsForLedger(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<FleetRow[]> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return [];
  if (scope.filterUserIds.includes(actorUserId)) {
    await refreshActorXbtMarkIfNeeded(actorUserId);
  }
  return withHouseholdLedgerDb(scope, (db) =>
    loadFleetRowsFromDbForUserIds(db, scope.filterUserIds),
  );
}

export { computeFleetTotals } from "@/lib/captain/fleet/fleet-shared";

export async function getSymbolPriceHistory(
  ref: {
    symbol: string;
    assetClass: string;
    pricingTicker?: string | null;
    limit?: number;
  },
  limit = 90,
): Promise<PriceHistoryPoint[]> {
  const resolvedLimit = ref.limit ?? limit;
  const lookupSymbols = priceHistoryLookupSymbols(ref);

  return withServiceDb(async (db) => {
    const rows = await db
      .select({
        date: priceHistory.priceDate,
        close: priceHistory.close,
      })
      .from(priceHistory)
      .where(
        and(
          inArray(priceHistory.symbol, lookupSymbols),
          sql`${priceHistory.assetClass} = ${ref.assetClass}`,
        ),
      )
      .orderBy(desc(priceHistory.priceDate))
      .limit(resolvedLimit);

    return dropPreBreakPriceHistory(
      rows
        .map((r) => ({
          date: r.date,
          close: num(r.close) ?? 0,
        }))
        .reverse(),
      { assetClass: ref.assetClass },
    );
  });
}

export async function getCashBalanceHistory(
  actorUserId: string,
  accountId: string,
  symbol: string,
  currentBalance?: number | null,
  personFilter: HouseholdPersonFilter = { kind: "all" },
  windowDays = CASH_BALANCE_HISTORY_DAYS,
): Promise<CashBalancePoint[]> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return [];
  const events = await withHouseholdLedgerDb(scope, (db) =>
    db
      .select({
        transactionDate: transactions.transactionDate,
        transactionType: transactions.transactionType,
        quantity: transactions.quantity,
      })
      .from(transactions)
      .where(
        and(
          ledgerUserIdPredicate(transactions.userId, scope.filterUserIds),
          eq(transactions.accountId, accountId),
          eq(transactions.symbol, symbol),
        ),
      )
      .orderBy(asc(transactions.transactionDate), asc(transactions.id)),
  );

  const cashEvents = events.map((row) => ({
    transactionDate: String(row.transactionDate),
    transactionType: row.transactionType,
    quantity: num(row.quantity) ?? 0,
  }));
  const referenceDate = new Date().toISOString().slice(0, 10);

  if (logbookCashHistoryIsSnapshotOnly(cashEvents)) {
    const deltas = await loadCashActualDeltas(scope, accountId);
    if (deltas.length > 0) {
      const opening = latestCashOpening(cashEvents);
      const endBalance = opening
        ? currentBalance != null && Number.isFinite(currentBalance)
          ? currentBalance
          : opening.quantity
        : deltas.reduce((sum, delta) => sum + delta.signed, 0);
      return buildAnchoredCashBalanceHistory(deltas, {
        endBalance,
        endDate: opening?.date ?? referenceDate,
        windowDays,
        referenceDate,
      });
    }
  }

  return buildCashBalanceHistory(cashEvents, {
    windowDays,
    referenceDate,
    ...(currentBalance != null && Number.isFinite(currentBalance)
      ? { currentBalance }
      : {}),
  });
}

/** Exported for the cleared-twin DB test (cash-totals-cleared-twin). */
export async function loadCashActualDeltas(
  scope: Awaited<ReturnType<typeof resolveHouseholdLedgerScope>>,
  accountId: string,
): Promise<CashActualDelta[]> {
  const rows = await withHouseholdLedgerDb(scope, (db) =>
    db
      .select({
        date: budgetTransactions.date,
        amount: budgetTransactions.amount,
        flow: budgetTransactions.flow,
        splitRole: budgetTransactions.splitRole,
      })
      .from(budgetTransactions)
      .where(
        and(
          ledgerUserIdPredicate(budgetTransactions.userId, scope.filterUserIds),
          eq(budgetTransactions.accountId, accountId),
          notClearedHashedTwinClause(),
        ),
      ),
  );

  const deltas: CashActualDelta[] = [];
  for (const row of rows) {
    if (!bookingCashActualCountsTowardBalance(row.splitRole)) continue;
    const amount = num(row.amount);
    if (amount == null) continue;
    const signed =
      row.flow === "income" ? amount : row.flow === "expense" ? -amount : null;
    if (signed == null) continue;
    deltas.push({ date: String(row.date).slice(0, 10), signed });
  }
  return deltas;
}

export async function getSymbolTransactions(
  actorUserId: string,
  symbol: string,
  limit = 8,
  accountId?: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
) {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return [];
  return withHouseholdLedgerDb(scope, (db) =>
    db
      .select({
        id: transactions.id,
        transactionDate: transactions.transactionDate,
        transactionType: transactions.transactionType,
        quantity: transactions.quantity,
        price: transactions.price,
        amountEur: transactions.amountEur,
        notes: transactions.notes,
        externalRef: transactions.externalRef,
        accountName: accounts.name,
      })
      .from(transactions)
      .innerJoin(accounts, eq(transactions.accountId, accounts.id))
      .where(
        and(
          ledgerUserIdPredicate(transactions.userId, scope.filterUserIds),
          eq(transactions.symbol, symbol),
          accountId ? eq(transactions.accountId, accountId) : undefined,
        ),
      )
      .orderBy(desc(transactions.transactionDate))
      .limit(limit),
  );
}

/** Buy / sell / transfer / split / opening for the holding-life chart. */
export async function getSymbolChartEvents(
  actorUserId: string,
  symbol: string,
  limit = POSITION_SHEET_CHART_EVENT_FETCH,
  accountId?: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
) {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return [];
  return withHouseholdLedgerDb(scope, (db) =>
    db
      .select({
        id: transactions.id,
        transactionDate: transactions.transactionDate,
        transactionType: transactions.transactionType,
        quantity: transactions.quantity,
        price: transactions.price,
        amountEur: transactions.amountEur,
        notes: transactions.notes,
      })
      .from(transactions)
      .where(
        and(
          ledgerUserIdPredicate(transactions.userId, scope.filterUserIds),
          eq(transactions.symbol, symbol),
          inArray(transactions.transactionType, [
            ...POSITION_CHART_EVENT_TYPES,
          ]),
          accountId ? eq(transactions.accountId, accountId) : undefined,
        ),
      )
      .orderBy(desc(transactions.transactionDate))
      .limit(limit),
  );
}

/** Overlay events inside a closed-round window (weekend-padded, not last-N). */
export async function getSymbolChartEventsBetween(
  actorUserId: string,
  symbol: string,
  range: { from: string; to: string },
  accountId?: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
) {
  const from =
    shiftIsoDate(range.from, -POSITION_CHART_WEEKEND_SNAP_DAYS) ?? range.from;
  const to =
    shiftIsoDate(range.to, POSITION_CHART_WEEKEND_SNAP_DAYS) ?? range.to;
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return [];
  return withHouseholdLedgerDb(scope, (db) =>
    db
      .select({
        id: transactions.id,
        transactionDate: transactions.transactionDate,
        transactionType: transactions.transactionType,
        quantity: transactions.quantity,
        price: transactions.price,
        amountEur: transactions.amountEur,
        currency: transactions.currency,
        notes: transactions.notes,
      })
      .from(transactions)
      .where(
        and(
          ledgerUserIdPredicate(transactions.userId, scope.filterUserIds),
          eq(transactions.symbol, symbol),
          inArray(transactions.transactionType, [
            ...POSITION_CHART_EVENT_TYPES,
          ]),
          gte(transactions.transactionDate, from),
          lte(transactions.transactionDate, to),
          accountId ? eq(transactions.accountId, accountId) : undefined,
        ),
      )
      .orderBy(desc(transactions.transactionDate)),
  );
}

/**
 * Latest dividend cash event for the position sheet (may not be in the recent list).
 * Portfolio-base amount; not broker marketing yield.
 */
export async function getLastSymbolDividend(
  actorUserId: string,
  symbol: string,
  accountId?: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
) {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return null;
  const rows = await withHouseholdLedgerDb(scope, (db) =>
    db
      .select({
        id: transactions.id,
        transactionDate: transactions.transactionDate,
        transactionType: transactions.transactionType,
        amountEur: transactions.amountEur,
      })
      .from(transactions)
      .where(
        and(
          ledgerUserIdPredicate(transactions.userId, scope.filterUserIds),
          eq(transactions.symbol, symbol),
          eq(transactions.transactionType, "dividend"),
          accountId ? eq(transactions.accountId, accountId) : undefined,
        ),
      )
      .orderBy(desc(transactions.transactionDate), desc(transactions.id))
      .limit(1),
  );
  return rows[0] ?? null;
}

export async function getFleetPageData(
  userId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
) {
  // Locale uses cookies/headers — must stay outside unstable_cache.
  const locale = await resolveRequestLocale();
  const personKey = serializeHouseholdPersonFilter(personFilter);

  // Performance: short-lived cache for page data (prices stable between refreshes).
  // Combined with no eager writes/heals.
  return unstable_cache(
    async (uid: string, loc: CaptainLocale, person: string) => {
      const filter = parseHouseholdPersonFilter(person);
      // Portemonnaie S5 (S3-7): flag on, FX Portemonnaie wallets are out of the
      // /fleet rows and totals (same rows as net worth). Flag off: the same
      // getFleetRowsForLedger rows as main. Dynamic import avoids a cycle.
      const { getNetWorthFleetRows } = await import(
        "@/lib/captain/budget/budget-cash-fx-networth"
      );
      const [rows, accountList, profile, instruments] = await Promise.all([
        getNetWorthFleetRows(uid, filter),
        getFleetAccountsForLedger(uid, filter),
        getCaptainProfile(uid),
        listUserInstruments(uid, filter),
      ]);

      const summary = await calculatePortfolioSummary(
        fleetRowsToHoldingInputs(rows),
        profile.baseCurrency,
      );
      const enrichedById = new Map(
        summary.enrichedHoldings.map((h) => [h.id ?? h.symbol, h]),
      );
      const rowsWithWeight = rows.map((row) => {
        const enriched =
          enrichedById.get(row.id) ?? enrichedById.get(row.symbol);
        if (!enriched) {
          return {
            ...row,
            weightPct:
              row.weightPct ??
              (summary.totalMarketValueBase > 0 && row.marketValue != null
                ? (row.marketValue / summary.totalMarketValueBase) * 100
                : null),
          };
        }
        return applyHoldingFx(row, enriched);
      });

      const totals = computeFleetTotals(rowsWithWeight);
      const fxPairs = collectActiveFxPairs(
        rowsWithWeight,
        profile.baseCurrency,
      ).pairs;

      return {
        rows: rowsWithWeight,
        accounts: accountList,
        instruments,
        baseCurrency: profile.baseCurrency,
        fxAsOf: summary.fxAsOf,
        fxStale: summary.fxStale,
        fxReferenceDate: summary.fxReferenceDate,
        fxRateInfo: summary.fxRateInfo,
        fxPairs,
        marketFreshness: summarizeMarketFreshnessForLocale(
          loc,
          rowsWithWeight.map((row) => ({
            priceUpdatedAt: row.priceUpdatedAt,
            priceFeedStatus: row.priceFeedStatus,
          })),
          {
            fxAsOf: summary.fxAsOf,
            fxStale: summary.fxStale,
            fxReferenceDate: summary.fxReferenceDate,
            hasFxPairs: fxPairs.length > 0,
          },
        ),
        totals: { ...totals, totalAum: summary.totalMarketValueBase },
      };
    },
    ["fleet-page-data"],
    { revalidate: 30, tags: [`fleet-page-${userId}`] },
  )(userId, locale, personKey);
}

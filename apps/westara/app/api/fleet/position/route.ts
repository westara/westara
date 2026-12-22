import { NextResponse } from "next/server";

import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  getCashBalanceHistory,
  getLastSymbolDividend,
  getSymbolChartEvents,
  getSymbolPriceHistory,
  getSymbolTransactions,
} from "@/lib/captain/fleet";
import {
  POSITION_SHEET_CHART_EVENT_FETCH,
  POSITION_SHEET_PRICE_HISTORY_FETCH,
  POSITION_SHEET_RECENT_EVENT_LIMIT,
} from "@/lib/captain/fleet/fleet-position-chart-overlay-shared";
import { pickLastLoggedDividend } from "@/lib/captain/fleet/fleet-position-shared";
import { getEquityFundamentals } from "@/lib/captain/fundamentals/fundamentals-service";
import { getUserInstrument } from "@/lib/captain/pricing/instruments";
import {
  ensurePriceHistoryForSymbol,
  type SeedPriceHistoryInstrument,
} from "@/lib/captain/pricing/price-history-service";
import { resolveHistoryInstrumentRef } from "@/lib/captain/pricing/price-lookup-shared";
import { resolvePricingCredentials } from "@/lib/captain/pricing/pricing-credentials";
import { buildIndicatorSeries } from "@/lib/captain/radar/indicator-series";
import { getLogbookNetQuantityForAccount } from "@/lib/captain/reports/logbook";
import { attachRealizedPnlToTransactions } from "@/lib/captain/reports/logbook-realized";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson();

  const { searchParams } = new URL(request.url);
  const personFilter = personFilterFromRequestUrl(request.url);
  const symbol = searchParams.get("symbol");
  const assetClass = searchParams.get("assetClass");
  const accountId = searchParams.get("accountId");
  const pricingTicker = searchParams.get("pricingTicker");

  if (!symbol || !assetClass) {
    return NextResponse.json(
      { error: "symbol and assetClass required" },
      { status: 400 },
    );
  }

  const reconcilePromise = accountId
    ? getLogbookNetQuantityForAccount(userId, symbol, accountId, personFilter)
    : Promise.resolve(null);

  if (assetClass === "cash") {
    if (!accountId) {
      return NextResponse.json(
        { error: "accountId required for cash positions" },
        { status: 400 },
      );
    }

    const [transactions, reconcile] = await Promise.all([
      getSymbolTransactions(
        userId,
        symbol,
        POSITION_SHEET_RECENT_EVENT_LIMIT,
        accountId,
        personFilter,
      ),
      reconcilePromise,
    ]);

    const balanceHistory = await getCashBalanceHistory(
      userId,
      accountId,
      symbol,
      reconcile?.netQuantity,
      personFilter,
    );

    return NextResponse.json({
      balanceHistory,
      priceHistory: [],
      chartEvents: [],
      transactions: await attachRealizedPnlToTransactions(
        userId,
        symbol,
        accountId,
        transactions,
        personFilter,
      ),
      lastDividend: null,
      indicatorSeries: [],
      fundamentals: null,
      logbookNetQuantity: reconcile?.netQuantity ?? null,
      logbookEventCount: reconcile?.eventCount ?? 0,
    });
  }

  // Listing-keyed history: heal a poisoned book-symbol tape (TOI vs 60D.F)
  // then read. Query ticker wins; if omitted, use the stored listing so a
  // forgotten param cannot read Yahoo's other TOI (US oncology).
  const stored = await getUserInstrument(userId, symbol, personFilter);
  const historyRef = resolveHistoryInstrumentRef({
    symbol,
    assetClass,
    queryPricingTicker: pricingTicker,
    storedPricingTicker: stored?.pricingTicker ?? null,
  });
  const creds = await resolvePricingCredentials(userId);
  try {
    await ensurePriceHistoryForSymbol(
      {
        symbol: historyRef.symbol,
        assetClass:
          historyRef.assetClass as SeedPriceHistoryInstrument["assetClass"],
        pricingTicker: historyRef.pricingTicker,
      },
      { creds },
    );
  } catch (error) {
    logger.warn("fleet.position.history_heal_failed", {
      userId,
      symbol,
      assetClass,
      pricingTicker: historyRef.pricingTicker ?? null,
      error: error instanceof Error ? error.message : String(error),
    });
  }

  // Fundamentals: cache-only on this critical path (no vendor waterfall).
  // Live refresh is deferred via GET /api/fleet/fundamentals after the sheet opens.
  const [
    priceHistory,
    transactions,
    chartEvents,
    reconcile,
    fundamentals,
    lastDividendRow,
  ] = await Promise.all([
    getSymbolPriceHistory(historyRef, POSITION_SHEET_PRICE_HISTORY_FETCH),
    getSymbolTransactions(
      userId,
      symbol,
      POSITION_SHEET_RECENT_EVENT_LIMIT,
      accountId ?? undefined,
      personFilter,
    ),
    getSymbolChartEvents(
      userId,
      symbol,
      POSITION_SHEET_CHART_EVENT_FETCH,
      accountId ?? undefined,
      personFilter,
    ),
    reconcilePromise,
    getEquityFundamentals({
      symbol,
      assetClass,
      pricingTicker: historyRef.pricingTicker,
      userId,
      mode: "cache",
    }),
    getLastSymbolDividend(userId, symbol, accountId ?? undefined, personFilter),
  ]);

  const indicatorSeries = buildIndicatorSeries(priceHistory.slice(-90));
  const lastDividend = lastDividendRow
    ? pickLastLoggedDividend([lastDividendRow])
    : null;

  return NextResponse.json({
    priceHistory,
    chartEvents,
    transactions: await attachRealizedPnlToTransactions(
      userId,
      symbol,
      accountId,
      transactions,
      personFilter,
    ),
    lastDividend,
    indicatorSeries,
    fundamentals,
    logbookNetQuantity: reconcile?.netQuantity ?? null,
    logbookEventCount: reconcile?.eventCount ?? 0,
  });
}

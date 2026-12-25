import { NextResponse } from "next/server";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { isBtcSymbol } from "@/lib/captain/bridge/treasury-shared";
import { BITCOIN_ASSET_CLASS } from "@/lib/captain/core/asset-class-shared";
import {
  getSymbolChartEventsBetween,
  getSymbolPriceHistory,
} from "@/lib/captain/fleet";
import { POSITION_SHEET_PRICE_HISTORY_FETCH } from "@/lib/captain/fleet/fleet-position-chart-overlay-shared";
import { getUserInstrument } from "@/lib/captain/pricing/instruments";
import { resolveHistoryInstrumentRef } from "@/lib/captain/pricing/price-lookup-shared";
import { pickClosedRoundQuoteCurrency } from "@/lib/captain/reports/closed-round-chart-shared";
import { reportsLockedResponse } from "@/lib/captain/reports/reports-access";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";

export const dynamic = "force-dynamic";

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: Request) {
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson();
  const locked = await reportsLockedResponse(userId, resolveRequestId(request));
  if (locked) return locked;

  const { searchParams } = new URL(request.url);
  const personFilter = personFilterFromRequestUrl(request.url);
  const symbol = searchParams.get("symbol")?.trim() ?? "";
  const accountId = searchParams.get("accountId")?.trim() ?? "";
  const openDate = searchParams.get("openDate")?.trim() ?? "";
  const closeDate = searchParams.get("closeDate")?.trim() ?? "";

  if (
    !symbol ||
    !accountId ||
    !ISO_DAY.test(openDate) ||
    !ISO_DAY.test(closeDate)
  ) {
    return NextResponse.json(
      { error: "symbol, accountId, openDate and closeDate required" },
      { status: 400 },
    );
  }

  const [stored, chartEvents] = await Promise.all([
    getUserInstrument(userId, symbol, personFilter),
    getSymbolChartEventsBetween(
      userId,
      symbol,
      { from: openDate, to: closeDate },
      accountId,
      personFilter,
    ),
  ]);
  const assetClass = stored?.assetClass
    ? stored.assetClass
    : isBtcSymbol(symbol)
      ? BITCOIN_ASSET_CLASS
      : null;

  const quoteCurrency = pickClosedRoundQuoteCurrency(chartEvents);

  if (!assetClass) {
    return NextResponse.json(
      {
        priceHistory: [],
        chartEvents,
        quoteCurrency,
      },
      { headers: { "Cache-Control": "private, max-age=300" } },
    );
  }

  const historyRef = resolveHistoryInstrumentRef({
    symbol,
    assetClass,
    storedPricingTicker: stored?.pricingTicker ?? null,
  });

  // Stored tape only — do not seed or heal vendors on a closed-round open.
  const priceHistory = await getSymbolPriceHistory(
    historyRef,
    POSITION_SHEET_PRICE_HISTORY_FETCH,
  );

  return NextResponse.json(
    {
      priceHistory,
      chartEvents,
      quoteCurrency,
    },
    { headers: { "Cache-Control": "private, max-age=300" } },
  );
}

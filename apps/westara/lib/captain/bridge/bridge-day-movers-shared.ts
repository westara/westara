/**
 * Holdings that count towards „Heute“ (hero line, bar, day drivers).
 *
 * The vendor's day % is the move of the last session, whenever that was. On a
 * Saturday it is still Friday's, before the opening bell still yesterday's.
 * A share therefore only counts when its market traded on the captain's own
 * calendar day; until then it stands still (0 %).
 */

import {
  type BridgeMover,
  type BridgeMoverSourceRow,
  buildBridgeTradableMovers,
} from "@/lib/captain/bridge/bridge-shared";
import type { FleetRow } from "@/lib/captain/fleet/fleet-shared";
import { hasMarketTradedOnDayOf } from "@/lib/captain/pricing/market-session-shared";
import { PRICE_MARK_ATTENTION_MS } from "@/lib/captain/pricing/price-ttl-shared";

type DayMoverRow = Pick<
  FleetRow,
  | "id"
  | "accountId"
  | "symbol"
  | "name"
  | "assetClass"
  | "pricingTicker"
  | "quoteMode"
  | "marketValue"
  | "dayChangePct"
  | "priceUpdatedAt"
  | "marketTime"
> & { momentum: Pick<FleetRow["momentum"], "score"> };

/**
 * When the mark was fetched. A day % only reaches a row while its shared mark
 * is younger than PRICE_MARK_ATTENTION_MS, so an older stamp is lifted to that.
 */
function markFetchedAt(priceUpdatedAt: string | null, now: Date): Date {
  const stamp = priceUpdatedAt ? Date.parse(priceUpdatedAt) : Number.NaN;
  const latest = now.getTime();
  if (!Number.isFinite(stamp)) return now;
  return new Date(
    Math.min(latest, Math.max(latest - PRICE_MARK_ATTENTION_MS, stamp)),
  );
}

/**
 * Day % from Fleet marks (listing-aware price_cache) — never unrealized total
 * P&L and never AUM-vs-yesterday. Missing marks are omitted so Tag can stay
 * hidden instead of printing a fake flat day.
 */
export function tradableMoversFromFleetRows(
  rows: readonly DayMoverRow[],
  timeZone: string | null | undefined,
  now: Date = new Date(),
): BridgeMover[] {
  const sources: BridgeMoverSourceRow[] = [];
  for (const row of rows) {
    const changePct = row.dayChangePct;
    const marketValue = row.marketValue ?? 0;
    if (row.quoteMode === "statement") continue;
    if (marketValue <= 0 || changePct == null || !Number.isFinite(changePct)) {
      continue;
    }
    const tradedToday = hasMarketTradedOnDayOf({
      assetClass: row.assetClass,
      pricingTicker: row.pricingTicker ?? row.symbol,
      quotedAt: markFetchedAt(row.priceUpdatedAt, now),
      marketTime: row.marketTime,
      timeZone,
      now,
    });
    sources.push({
      id: row.id,
      accountId: row.accountId,
      symbol: row.symbol,
      name: row.name,
      assetClass: row.assetClass,
      changePct: tradedToday ? changePct : 0,
      momentumScore: row.momentum.score,
      marketValue,
    });
  }
  return buildBridgeTradableMovers(sources);
}

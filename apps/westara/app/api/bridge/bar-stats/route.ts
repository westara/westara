import { NextResponse } from "next/server";

import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { getBridgeBarStats } from "@/lib/captain/bridge";
import { formatBarTreasuryStats } from "@/lib/captain/bridge/bar-stats-shared";
import { quotedBridgeDayChange } from "@/lib/captain/bridge/bridge-shared";
import { bridgeHeroDayChangePct } from "@/lib/captain/bridge/family-wealth-shared";
import { formatUebersichtDeltaPct } from "@/lib/captain/bridge/uebersicht-header-shared";
import {
  formatPercentPoints,
  formatSignedMoney,
  protectNumericDisplay,
} from "@/lib/captain/core/formatters";
import { isProfileNotFoundError } from "@/lib/captain/profile/profile-not-found-shared";
import { formatLocaleForUiLocale } from "@/lib/i18n/config";
import { resolveRequestLocale } from "@/lib/i18n/resolve-locale";

export const dynamic = "force-dynamic";

/** Compact one-decimal weight for bar chrome (locale separators). */
function formatBarWeightPct(value: number, formatLocale: string): string {
  return protectNumericDisplay(formatPercentPoints(value, formatLocale));
}

export async function GET() {
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson();

  const barAndLocale = await Promise.all([
    getBridgeBarStats(userId),
    resolveRequestLocale(),
  ]).catch((error: unknown) => {
    if (isProfileNotFoundError(error)) return null;
    throw error;
  });
  if (!barAndLocale) return unauthorizedJson();
  const [bar, locale] = barAndLocale;
  const formatLocale = formatLocaleForUiLocale(locale);
  const quotedDay = quotedBridgeDayChange(bar.dayChange, bar.dayChangePct);
  // Heute % is measured against the hero total (gold: bar.totalAum = totalWealth),
  // the same denominator as the Übersicht hero. The euro stays the
  // quoted tradable P&L. No quote → null / "—"; non-positive gold → quoted %.
  const heroDayPct = quotedDay
    ? bridgeHeroDayChangePct(quotedDay, bar.totalAum)
    : null;

  const presentation = !bar.hasData
    ? {
        dayChangeLabel: "—",
        dayChangePctLabel: "—",
        dayChangeDirection: "flat" as const,
        btcDominanceLabel: "—",
      }
    : {
        dayChangeLabel: quotedDay
          ? formatSignedMoney(
              quotedDay.dayChange,
              bar.baseCurrency,
              formatLocale,
            )
          : "—",
        dayChangePctLabel:
          formatUebersichtDeltaPct(heroDayPct, formatLocale) ?? "—",
        dayChangeDirection: quotedDay
          ? quotedDay.dayChange > 0
            ? ("up" as const)
            : quotedDay.dayChange < 0
              ? ("down" as const)
              : ("flat" as const)
          : ("flat" as const),
        btcDominanceLabel: formatBarWeightPct(bar.btcWeightPct, formatLocale),
      };

  return NextResponse.json({
    ok: true,
    aumLabel: bar.aumLabel,
    aumLabelCompact: bar.aumLabelCompact,
    totalAum: bar.hasData ? bar.totalAum : 0,
    dayChange: quotedDay?.dayChange ?? null,
    dayChangePct: heroDayPct,
    ...presentation,
    treasury: bar.hasData
      ? formatBarTreasuryStats(bar.treasury, formatLocale)
      : null,
    cashOnHand: bar.hasData ? bar.treasury.cashValue : null,
    cashAsOfDate: bar.hasData ? bar.treasury.cashAsOfDate : null,
    lastUpdated: bar.lastUpdated,
    lastUpdatedTitle: bar.lastUpdatedTitle,
    priceRelativeLabel: bar.priceRelativeLabel,
    needsFeedCount: bar.needsFeedCount,
    hasFleetData: bar.hasData,
  });
}

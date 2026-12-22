import {
  formatCashTreasuryLabelCompact,
  type TreasuryBreakdown,
} from "@/lib/captain/bridge/treasury-shared";
import {
  DEFAULT_FORMAT_LOCALE,
  formatPercentPoints,
} from "@/lib/captain/core/formatters";
import { BAR_NO_FLEET_LABEL } from "@/lib/captain/fleet/fleet-empty-shared";

export type BarTreasuryStats = {
  cashPct: number;
  btcPct: number;
  equitiesPct: number;
  xbtPct: number;
  cashCurrencies: string[];
  /** Latest cash logbook as-of (ISO date); null when unknown. */
  cashAsOfDate: string | null;
  /**
   * Fallback allocation line for non-UI consumers.
   * CaptainsBar rebuilds with i18n + smart cash label + UI locale.
   */
  allocationLabel: string;
};

/** Compact treasury slice labels for the sticky Captain bar API. */
export function formatBarTreasuryStats(
  treasury: TreasuryBreakdown,
  formatLocale: string = DEFAULT_FORMAT_LOCALE,
): BarTreasuryStats {
  const fmt = (pct: number) => formatPercentPoints(pct, formatLocale);
  const cashLabel = formatCashTreasuryLabelCompact(
    treasury.cashCurrencies,
    "cash",
  );
  const xbtPct = treasury.xbtPct;
  const allocationLabel = `${fmt(treasury.equitiesPct)} Investments · ${fmt(treasury.cashPct)} ${cashLabel} · ${fmt(treasury.btcPct)} Bitcoin`;
  return {
    cashPct: treasury.cashPct,
    btcPct: treasury.btcPct,
    equitiesPct: treasury.equitiesPct,
    xbtPct,
    cashCurrencies: treasury.cashCurrencies,
    cashAsOfDate: treasury.cashAsOfDate,
    allocationLabel:
      xbtPct > 0
        ? `${allocationLabel} · ${fmt(xbtPct)} Bitcoin XBT`
        : allocationLabel,
  };
}

/** Labels shown in CaptainsBar when the fleet has not been imported yet. */
export function emptyBarStatsPresentation() {
  return {
    aumLabel: BAR_NO_FLEET_LABEL,
    aumLabelCompact: BAR_NO_FLEET_LABEL,
    dayChangeLabel: "—",
    dayChangePctLabel: "—",
    dayChangeDirection: "flat" as const,
    btcDominanceLabel: "—",
    hasData: false,
  };
}

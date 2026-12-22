"use client";

import { useQuery } from "@tanstack/react-query";

import type { CaptainsBarProps } from "@/components/captain/captains-bar";
import { useBaseCurrency } from "@/hooks/use-base-currency";
import { useFormatLocale } from "@/hooks/use-format-locale";
import type { BarTreasuryPct } from "@/lib/captain/bridge/bar-allocation-copy-shared";
import { captainBarStatsQueryKey } from "@/lib/captain/bridge/bar-stats-query-shared";
import type { BarTreasuryStats } from "@/lib/captain/bridge/bar-stats-shared";

type BarStatsResponse = {
  ok: boolean;
  aumLabel: string;
  aumLabelCompact: string;
  /** Gold total — market + included illiquid. */
  totalAum?: number;
  dayChange?: number;
  dayChangePct?: number;
  dayChangeLabel: string;
  dayChangePctLabel: string;
  dayChangeDirection: "up" | "down" | "flat";
  btcDominanceLabel: string;
  treasury: BarTreasuryStats | null;
  lastUpdated: string;
  lastUpdatedTitle: string;
  priceRelativeLabel: string | null;
  needsFeedCount: number;
  hasFleetData: boolean;
};

const EMPTY_BAR: Omit<CaptainsBarProps, "userEmail" | "onAiOpen"> = {
  aumLabel: "—",
  aumLabelCompact: "—",
  dayChangeLabel: "—",
  dayChangePctLabel: "—",
  dayChangeDirection: "flat",
  btcDominanceLabel: "—",
  treasuryStats: null,
  lastUpdated: "—",
  lastUpdatedTitle: undefined,
  priceRelativeLabel: null,
  needsFeedCount: 0,
  hasFleetData: false,
};

async function fetchBarStats(): Promise<BarStatsResponse> {
  const res = await fetch("/api/bridge/bar-stats", { cache: "no-store" });
  if (!res.ok) {
    throw new Error("Failed to load bar stats");
  }
  return res.json() as Promise<BarStatsResponse>;
}

export function useCaptainBarStats(enabled: boolean) {
  const formatLocale = useFormatLocale();
  const baseCurrency = useBaseCurrency();
  return useQuery({
    // Locale + base currency in key: server formats AUM/day — refetch on switch.
    queryKey: captainBarStatsQueryKey(formatLocale, baseCurrency),
    queryFn: fetchBarStats,
    enabled,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
  });
}

function toBarTreasuryPct(
  treasury: BarTreasuryStats | null,
): BarTreasuryPct | null {
  if (!treasury) return null;
  return {
    equitiesPct: treasury.equitiesPct,
    cashPct: treasury.cashPct,
    btcPct: treasury.btcPct,
    xbtPct: treasury.xbtPct,
    cashCurrencies: treasury.cashCurrencies,
  };
}

export function mapBarStatsToProps(
  data: BarStatsResponse | undefined,
): Omit<CaptainsBarProps, "userEmail" | "onAiOpen"> {
  if (!data?.ok) return EMPTY_BAR;
  return {
    aumLabel: data.aumLabel,
    aumLabelCompact: data.aumLabelCompact,
    dayChangeLabel: data.dayChangeLabel,
    dayChangePctLabel: data.dayChangePctLabel,
    dayChangeDirection: data.dayChangeDirection,
    btcDominanceLabel: data.btcDominanceLabel,
    treasuryStats: toBarTreasuryPct(data.treasury),
    lastUpdated: data.lastUpdated,
    lastUpdatedTitle: data.lastUpdatedTitle,
    priceRelativeLabel: data.priceRelativeLabel ?? null,
    needsFeedCount: data.needsFeedCount ?? 0,
    hasFleetData: data.hasFleetData,
  };
}

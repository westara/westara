"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";

import { useCaptainLocale } from "@/hooks/use-captain-locale";
import type {
  MarketFreshnessOptions,
  MarketFreshnessRow,
  MarketFreshnessSummary,
  MarketFreshnessTranslator,
} from "@/lib/captain/pricing/market-freshness-copy-shared";
import { presentMarketFreshness } from "@/lib/captain/pricing/market-freshness-copy-shared";

export function useMarketFreshnessSummary(
  rows: MarketFreshnessRow[],
  options: MarketFreshnessOptions = {},
): MarketFreshnessSummary {
  const { locale } = useCaptainLocale();
  const t = useTranslations("fleet.marketFreshness");
  const translator = useMemo<MarketFreshnessTranslator>(
    () => (key, values) =>
      values
        ? t(key, values as Record<string, string | number | Date>)
        : t(key),
    [t],
  );

  const { fxAsOf, fxStale, now, hasFxPairs } = options;

  return useMemo(
    () =>
      presentMarketFreshness(
        rows,
        { fxAsOf, fxStale, now, hasFxPairs },
        translator,
        locale,
      ),
    [rows, fxAsOf, fxStale, now, hasFxPairs, translator, locale],
  );
}

"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";

import type {
  BenchmarkIndexId,
  BenchmarkScope,
  BenchmarkWindow,
} from "@/lib/captain/reports/benchmark-shared";
import { formatMessage } from "@/lib/i18n/message-format";

/** Copy for the Berichte index tab (`reports.benchmarks`). */
export function useBenchmarkReportCopy() {
  const t = useTranslations("reports.benchmarks");

  return useMemo(
    () => ({
      controls: {
        indexAria: t("controls.indexAria"),
        scopeAria: t("controls.scopeAria"),
        windowAria: t("controls.windowAria"),
      },
      indexName: (id: BenchmarkIndexId) => t(`indexes.${id}`),
      scope: (scope: BenchmarkScope) => t(`scopes.${scope}`),
      scopeWealthHint: t("scopes.wealthHint"),
      window: (window: BenchmarkWindow) => t(`windows.${window}`),
      chart: {
        aria: (values: {
          yours: string;
          yoursEnd: string;
          index: string;
          indexEnd: string;
          from: string;
          to: string;
        }) => formatMessage(t.raw("chart.aria"), values),
        yours: (scope: BenchmarkScope) => t(`chart.yours.${scope}`),
        index: (index: string) =>
          formatMessage(t.raw("chart.index"), { index }),
        difference: t("chart.difference"),
      },
      source: (ticker: string, from: string, to: string) =>
        formatMessage(t.raw("source"), { ticker, from, to }),
      kpis: {
        yours: t("kpis.yours"),
        yoursHint: (date: string) =>
          formatMessage(t.raw("kpis.yoursHint"), { date }),
        index: (index: string) => formatMessage(t.raw("kpis.index"), { index }),
        indexHint: (amount: string, date: string) =>
          formatMessage(t.raw("kpis.indexHint"), { amount, date }),
        difference: t("kpis.difference"),
        ahead: (index: string) => formatMessage(t.raw("kpis.ahead"), { index }),
        behind: (index: string) =>
          formatMessage(t.raw("kpis.behind"), { index }),
        level: (index: string) => formatMessage(t.raw("kpis.level"), { index }),
      },
      flows: (moneyIn: string, moneyOut: string) =>
        formatMessage(t.raw("flows"), { in: moneyIn, out: moneyOut }),
      flowsHint: t("flowsHint"),
      flowsHintAria: t("flowsHintAria"),
      notes: {
        shortfall: (amount: string) =>
          formatMessage(t.raw("notes.shortfall"), { amount }),
        unvalued: (count: number) =>
          formatMessage(t.raw("notes.unvalued"), { count: String(count) }),
        indexBehind: (date: string) =>
          formatMessage(t.raw("notes.indexBehind"), { date }),
      },
      states: {
        noWealth: t("states.noWealth"),
        noIndex: t("states.noIndex"),
        currency: (currency: string) =>
          formatMessage(t.raw("states.currency"), { currency }),
      },
      disclaimer: t("disclaimer"),
    }),
    [t],
  );
}

export type BenchmarkReportCopy = ReturnType<typeof useBenchmarkReportCopy>;

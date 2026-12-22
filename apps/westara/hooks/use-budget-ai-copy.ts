"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";

import { useFormatLocale } from "@/hooks/use-format-locale";
import type { RadarXaiBadgeKind } from "@/lib/captain/ai/stock-intelligence-status-shared";
import { protectNumericDisplay } from "@/lib/captain/core/formatters";
import { numberFormatLocale } from "@/lib/i18n/config";
import { formatMessage } from "@/lib/i18n/message-format";

/** Signed amount for "{amount} € / month". The template already includes €. */
function formatSignedBandAmount(value: number, formatLocale: string): string {
  const body = protectNumericDisplay(
    new Intl.NumberFormat(numberFormatLocale(formatLocale), {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(Math.abs(value)),
  );
  if (value > 0) return protectNumericDisplay(`+${body}`);
  if (value < 0) return protectNumericDisplay(`−${body}`);
  return body;
}

export function useBudgetAiCopy() {
  const t = useTranslations("budgetAi");
  const formatLocale = useFormatLocale();

  const samplePrompts = useMemo(() => t.raw("samplePrompts") as string[], [t]);

  const connectionBadgeLabel = useMemo(() => {
    const labels: Record<RadarXaiBadgeKind, string> = {
      live_user: t("liveYourKey"),
      live_env: t("liveIncluded"),
      setup_needed: t("setupNeeded"),
      plan_required: t("planRequired"),
      not_connected: t("notConnected"),
    };
    return (kind: RadarXaiBadgeKind) => labels[kind];
  }, [t]);

  return useMemo(
    () => ({
      apiConnected: t("apiConnected"),
      liveYourKey: t("liveYourKey"),
      liveIncluded: t("liveIncluded"),
      setupNeeded: t("setupNeeded"),
      planRequired: t("planRequired"),
      notConnected: t("notConnected"),
      demoLocal: t("demoLocal"),
      connectionBadgeLabel,
      connectionHintSetup: t("connectionHintSetup"),
      connectionHintPlan: t("connectionHintPlan"),
      grokHub: t("grokHub"),
      year: t("year"),
      month: t("month"),
      samplePromptsLegend: t("samplePromptsLegend"),
      samplePrompts,
      runScenarioAnalyst: t("runScenarioAnalyst"),
      exportPdf: t("exportPdf"),
      chartActual: t("chartActual"),
      chartPlanned: t("chartPlanned"),
      scenarios: {
        title: t("scenarios.title"),
        hint: t("scenarios.hint"),
        hintAria: t("scenarios.hintAria"),
        periodLabel: t("scenarios.periodLabel"),
        periodSummary: (period: string) =>
          formatMessage(t.raw("scenarios.periodSummary"), { period }),
        dataLead: t("scenarios.dataLead"),
        dataBudgetLink: t("scenarios.dataBudgetLink"),
        dataJoin: t("scenarios.dataJoin"),
        dataActualsLink: t("scenarios.dataActualsLink"),
        dataSuffix: t("scenarios.dataSuffix"),
        questionLabel: t("scenarios.questionLabel"),
        questionOptional: t("scenarios.questionOptional"),
        questionPlaceholder: t("scenarios.questionPlaceholder"),
        clearQuestion: t("scenarios.clearQuestion"),
        promptsLabel: t("scenarios.promptsLabel"),
        running: t("scenarios.running"),
        resultsLabel: t("scenarios.resultsLabel"),
        emptyTitle: t("scenarios.emptyTitle"),
        emptyDescription: t("scenarios.emptyDescription"),
        insightsTitle: t("scenarios.insightsTitle"),
        scenariosTitle: t("scenarios.scenariosTitle"),
        recommendationsTitle: t("scenarios.recommendationsTitle"),
        categoryChartTitle: t("scenarios.categoryChartTitle"),
        trendChartTitle: t("scenarios.trendChartTitle"),
        monthlyDelta: (eur: number) =>
          formatMessage(t.raw("scenarios.monthlyDelta"), {
            amount: formatSignedBandAmount(eur, formatLocale),
          }),
      },
      toasts: {
        scenarioReady: t("toasts.scenarioReady"),
        scenarioFailed: t("toasts.scenarioFailed"),
        analysisFailed: t("toasts.analysisFailed"),
      },
    }),
    [t, samplePrompts, connectionBadgeLabel, formatLocale],
  );
}

export type BudgetAiCopy = ReturnType<typeof useBudgetAiCopy>;

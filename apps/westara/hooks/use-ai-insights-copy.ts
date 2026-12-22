"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";

import type { AiInsightScope } from "@/lib/captain/ai/ai-insights-shared";
import { formatMessage } from "@/lib/i18n/message-format";

export function useAiInsightsCopy() {
  const t = useTranslations("aiInsights");

  return useMemo(
    () => ({
      sheetTitle: t("sheetTitle"),
      sheetSub: t("sheetSub"),
      sheetSubForScope: (scope: AiInsightScope) => {
        if (scope === "budget") return t("sheetSubBudget");
        if (scope === "bridge") return t("sheetSubBridge");
        return t("sheetSubFleet");
      },
      regenerateAria: t("regenerateAria"),
      closeAria: t("closeAria"),
      summary: t("summary"),
      copySummary: t("copySummary"),
      summaryCopied: t("summaryCopied"),
      copyInsight: (title: string) =>
        formatMessage(t.raw("copyInsight"), { title }),
      insightCopied: t("insightCopied"),
      poweredByGrok: t("poweredByGrok"),
      localAnalysis: t("localAnalysis"),
      viewUsage: t("viewUsage"),
      insightsUpdatedGrok: t("insightsUpdatedGrok"),
      insightsUpdatedLocal: t("insightsUpdatedLocal"),
      couldNotLoad: t("couldNotLoad"),
      toastTitle: t("toastTitle"),
      regenerating: t("regenerating"),
      regeneratingScope: (scope: string) =>
        formatMessage(t.raw("regeneratingScope"), { scope }),
      unavailableTitle: t("unavailableTitle"),
      quotaDescription: t("quotaDescription"),
      quotaMessage: t("quotaMessage"),
      openIntegrations: t("openIntegrations"),
      tryAgain: t("tryAgain"),
      emptyTitle: t("emptyTitle"),
      emptyDescription: t("emptyDescription"),
      fallbackScope: t("fallbackScope"),
      triggerAria: (label: string) =>
        formatMessage(t.raw("triggerAria"), { label }),
    }),
    [t],
  );
}

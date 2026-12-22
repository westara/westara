"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";

import type { CaptainVerdict } from "@/lib/captain/ai/ai-intelligence-shared";
import type { RadarXaiBadgeKind } from "@/lib/captain/ai/stock-intelligence-status-shared";
import { formatMessage } from "@/lib/i18n/message-format";

const VERDICT_KEYS: CaptainVerdict[] = [
  "strong_buy",
  "buy",
  "hold",
  "sell",
  "strong_sell",
];

export function useWarRoomCopy() {
  const t = useTranslations("warRoom");

  const samplePrompts = useMemo(() => t.raw("samplePrompts") as string[], [t]);

  const verdictLabels = useMemo(() => {
    const labels = {} as Record<CaptainVerdict, string>;
    for (const key of VERDICT_KEYS) {
      labels[key] = t(`verdicts.${key}`);
    }
    return labels;
  }, [t]);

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

  const connectionHint = useMemo(() => {
    return (kind: RadarXaiBadgeKind): string | null => {
      if (kind === "setup_needed") return t("connectionHintSetup");
      if (kind === "plan_required") return t("connectionHintPlan");
      if (kind === "not_connected") return t("connectionHintNotConnected");
      return null;
    };
  }, [t]);

  return useMemo(
    () => ({
      title: t("title"),
      description: (captainName: string) =>
        formatMessage(t.raw("description"), { captainName }),
      apiConnected: t("apiConnected"),
      liveYourKey: t("liveYourKey"),
      liveIncluded: t("liveIncluded"),
      notConnected: t("notConnected"),
      setupNeeded: t("setupNeeded"),
      planRequired: t("planRequired"),
      demoLocal: t("demoLocal"),
      connectionBadgeLabel,
      connectionHint,
      modelHeavy: t("modelHeavy"),
      modelReasoning: t("modelReasoning"),
      grokHub: t("grokHub"),
      tickersLabel: t("tickersLabel"),
      tickersPlaceholder: t("tickersPlaceholder"),
      includeFleetContext: t("includeFleetContext"),
      samplePromptsLegend: t("samplePromptsLegend"),
      samplePrompts,
      runStockIntelligence: t("runStockIntelligence"),
      captainsVerdict: t("captainsVerdict"),
      confidencePct: (pct: number) =>
        formatMessage(t.raw("confidencePct"), { pct: String(pct) }),
      sentiment: t("sentiment"),
      riskReward: t("riskReward"),
      suggestedPosition: t("suggestedPosition"),
      equitiesBookPct: t("equitiesBookPct"),
      simulateTrade: t("simulateTrade"),
      exportPdf: t("exportPdf"),
      momentum: t("momentum"),
      crowdPsychology: t("crowdPsychology"),
      macroOverlay: t("macroOverlay"),
      risks: t("risks"),
      openWarRoom: t("openWarRoom"),
      verdictLabels,
      toasts: {
        reportReady: t("toasts.reportReady"),
        analysisFailed: t("toasts.analysisFailed"),
        holdTitle: t("toasts.holdTitle"),
        holdDescription: t("toasts.holdDescription"),
      },
      radarTabs: {
        tablistAria: t("radarTabs.tablistAria"),
        scan: t("radarTabs.scan"),
        scanShort: t("radarTabs.scanShort"),
        watchlist: t("radarTabs.watchlist"),
        watchlistShort: t("radarTabs.watchlistShort"),
        warRoom: t("radarTabs.warRoom"),
        warRoomShort: t("radarTabs.warRoomShort"),
        loading: t("radarTabs.loading"),
        scanEngine: t("radarTabs.scanEngine"),
        watchlistEngine: t("radarTabs.watchlistEngine"),
        warRoomEngine: t("radarTabs.warRoomEngine"),
        grokPathTitle: t("radarTabs.grokPathTitle"),
        grokPathPlan: t("radarTabs.grokPathPlan"),
        grokPathSetup: t("radarTabs.grokPathSetup"),
        grokPathHub: t("radarTabs.grokPathHub"),
        grokPathPlans: t("radarTabs.grokPathPlans"),
      },
    }),
    [t, samplePrompts, verdictLabels, connectionBadgeLabel, connectionHint],
  );
}

export type WarRoomCopy = ReturnType<typeof useWarRoomCopy>;

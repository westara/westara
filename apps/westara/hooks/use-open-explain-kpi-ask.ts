"use client";

import { useCallback } from "react";

import { useBaseCurrency } from "@/hooks/use-base-currency";
import { useHasFeature } from "@/hooks/use-entitlements";
import { useFamilyWealthCopy } from "@/hooks/use-family-wealth-copy";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { buildExplainKpiAskOpenDetail } from "@/lib/captain/ai/explain-kpi-ask-open-shared";
import type { ExplainMyNumbersContext } from "@/lib/captain/ai/explain-my-numbers-prompts-shared";
import { requestCaptainAiAssistant } from "@/lib/captain/integrations/xai-integration-shared";

/** Explain icon / link — opens Ask with metric context (auto-send when live). */
export function useOpenExplainKpiAsk() {
  const copy = useFamilyWealthCopy();
  const formatLocale = useFormatLocale();
  const currency = useBaseCurrency();
  const hasAiChatFeature = useHasFeature("ai_chat");

  return useCallback(
    (context: ExplainMyNumbersContext) => {
      const detail = buildExplainKpiAskOpenDetail({
        context,
        copy,
        formatLocale,
        currency,
        hasAiChatFeature,
      });
      requestCaptainAiAssistant(detail);
    },
    [copy, formatLocale, currency, hasAiChatFeature],
  );
}

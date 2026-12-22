"use client";

import { useMemo } from "react";

import { useFamilyWealthCopy } from "@/hooks/use-family-wealth-copy";
import {
  type AiInsightScope,
  aiInsightScopeLabels,
} from "@/lib/captain/ai/ai-insights-shared";

export function useAiInsightScopeLabels(): Record<AiInsightScope, string> {
  const copy = useFamilyWealthCopy();
  return useMemo(() => aiInsightScopeLabels(copy), [copy]);
}

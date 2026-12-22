"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";

export function useAiSharedCopy() {
  const t = useTranslations("aiShared");

  return useMemo(
    () => ({
      askGrok: t("askGrok"),
      askGrokHelp: t("askGrokHelp"),
      askGrokRowAria: t("askGrokRowAria"),
      grokLabel: t("grokLabel"),
      reconcileEmptyHint: t("reconcileEmptyHint"),
      openBudgetAiAria: t("openBudgetAiAria"),
      budgetAiCompact: t("budgetAiCompact"),
    }),
    [t],
  );
}

export type AiSharedCopy = ReturnType<typeof useAiSharedCopy>;

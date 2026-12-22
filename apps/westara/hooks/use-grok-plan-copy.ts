"use client";

import { useTranslations } from "next-intl";
import { useCallback, useMemo } from "react";

import {
  isGrokIncludedPlan,
  isSaasGrokIncludedPlan,
} from "@/lib/captain/integrations/grok-plan-shared";
import type { PlanId } from "@/lib/entitlements/catalog-shared";

export function useGrokPlanCopy() {
  const t = useTranslations("grokPlan");

  const labelForGrokPlanInclusion = useCallback(
    (
      planId: PlanId | null,
      hasUserApiKey: boolean,
      billingMode?: string | null,
    ): string => {
      if (hasUserApiKey) return t("planLabels.yourApiKey");
      if (isSaasGrokIncludedPlan(planId, billingMode)) {
        return t("includedTitle");
      }
      if (isGrokIncludedPlan(planId, billingMode)) {
        return t("planLabels.includedSovereign");
      }
      return t("planLabels.notIncludedFree");
    },
    [t],
  );

  return useMemo(
    () => ({
      includedTitle: t("includedTitle"),
      includedDescription: t("includedDescription"),
      includedEarlyAccessNote: t("includedEarlyAccessNote"),
      includedDpaNote: t("includedDpaNote"),
      advancedByokTitle: t("advancedByokTitle"),
      advancedByokDescription: t("advancedByokDescription"),
      freePlanUpgradeHint: t("freePlanUpgradeHint"),
      planLabels: {
        yourApiKey: t("planLabels.yourApiKey"),
        includedSovereign: t("planLabels.includedSovereign"),
        notIncludedFree: t("planLabels.notIncludedFree"),
      },
      labelForGrokPlanInclusion,
    }),
    [t, labelForGrokPlanInclusion],
  );
}

export type GrokPlanCopy = ReturnType<typeof useGrokPlanCopy>;

"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";

import type { PlanUpgradeFrictionKind } from "@/lib/billing/plan-upgrade-rescue-shared";

export type PlanUpgradeRescueCopy = {
  title: string;
  usageSymbols: (used: number, limit: number) => string;
  usageWatchlist: (used: number, limit: number) => string;
  benefitSolo: string;
  benefitFamily: string;
  benefitAi: string;
  benefitBudgetAi: string;
  benefitOpenBanking: string;
  cta: string;
  maybeLater: string;
  maybeLaterAria: string;
  trialLine: string;
  usageLabel: (
    kind: PlanUpgradeFrictionKind,
    used: number,
    limit: number,
  ) => string;
  benefitLines: (kind: PlanUpgradeFrictionKind) => string[];
};

export function usePlanUpgradeRescueCopy(): PlanUpgradeRescueCopy {
  const t = useTranslations("planUpgradeRescue");

  return useMemo(
    () => ({
      title: t("title"),
      usageSymbols: (used, limit) => t("usageSymbols", { used, limit }),
      usageWatchlist: (used, limit) => t("usageWatchlist", { used, limit }),
      benefitSolo: t("benefitSolo"),
      benefitFamily: t("benefitFamily"),
      benefitAi: t("benefitAi"),
      benefitBudgetAi: t("benefitBudgetAi"),
      benefitOpenBanking: t("benefitOpenBanking"),
      cta: t("cta"),
      maybeLater: t("maybeLater"),
      maybeLaterAria: t("maybeLaterAria"),
      trialLine: t("trialLine"),
      usageLabel: (kind, used, limit) => {
        if (kind === "quota_watchlist") {
          return t("usageWatchlist", { used, limit });
        }
        if (kind === "quota_symbols") {
          return t("usageSymbols", { used, limit });
        }
        return "";
      },
      benefitLines: (kind) => {
        if (kind === "budget_intelligence") {
          return [t("benefitBudgetAi"), t("benefitFamily")];
        }
        if (kind === "bank_open_banking") {
          return [t("benefitOpenBanking"), t("benefitFamily")];
        }
        if (kind === "ai_gate" || kind === "ai_insights") {
          return [t("benefitAi"), t("benefitFamily")];
        }
        return [t("benefitSolo"), t("benefitFamily")];
      },
    }),
    [t],
  );
}

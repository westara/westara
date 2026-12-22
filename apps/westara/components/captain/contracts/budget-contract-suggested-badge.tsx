"use client";

import { useTranslations } from "next-intl";

export function BudgetContractSuggestedBadge() {
  const t = useTranslations("pages.budgetContracts");
  return (
    <span className="captain-type-meta shrink-0 text-muted-foreground">
      {t("suggested")}
    </span>
  );
}

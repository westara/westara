"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";

import type { StatementGapCopy } from "@/lib/captain/budget/budget-statement-shared";

/** Wording of a statement difference, the same on Konten and Buchungen. */
export function useStatementGapCopy(): StatementGapCopy & { hint: string } {
  const t = useTranslations("accounts.statementGap");
  return useMemo(
    () => ({
      more: (delta, date) => t("more", { delta, date }),
      less: (delta, date) => t("less", { delta, date }),
      file: (period, delta) => t("file", { period, delta }),
      hint: t("hint"),
    }),
    [t],
  );
}

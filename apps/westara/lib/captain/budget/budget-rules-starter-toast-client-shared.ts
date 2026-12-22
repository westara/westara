"use client";

/** Client toast for Autopilot starter rules inserted on first bank path. */

import { BUDGET_RULES_PAGE_HREF } from "@/lib/captain/budget/budget-rules-shared";
import { showCaptainResultToast } from "@/lib/captain/toast/captain-result-toast";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { formatMessage } from "@/lib/i18n/message-format";

export type StarterBudgetRulesToastCopy = {
  addedOne: string;
  addedMany: string;
  description: string;
  openRules: string;
};

export function showStarterBudgetRulesToast(
  count: number,
  copy: StarterBudgetRulesToastCopy,
): void {
  if (count <= 0) return;
  const title =
    count === 1
      ? copy.addedOne
      : formatMessage(copy.addedMany, { count: String(count) });
  showCaptainResultToast(
    {
      tone: "success",
      title,
      support: copy.description,
      actionLabel: copy.openRules,
    },
    {
      onAction: () => {
        window.location.assign(
          withHouseholdPersonQuery(BUDGET_RULES_PAGE_HREF),
        );
      },
    },
  );
}

"use client";

import type { ComponentProps } from "react";
import { Expense90dAuditBlock } from "@/components/captain/budget/expense-90d-audit-block";
import { BudgetCompanionNotices } from "@/components/captain/notices/notice-surfaces";

export function BudgetSpendHints({
  drafts,
  expense90dFacts,
}: {
  drafts: ComponentProps<typeof BudgetCompanionNotices>["drafts"];
  expense90dFacts: ComponentProps<typeof Expense90dAuditBlock>["facts"];
}) {
  if (drafts.length === 0 && expense90dFacts.length === 0) return null;
  return (
    <div className="captain-hint-group">
      {drafts.length > 0 ? (
        <BudgetCompanionNotices surface="spend" drafts={drafts} />
      ) : null}
      {expense90dFacts.length > 0 ? (
        <Expense90dAuditBlock facts={expense90dFacts} />
      ) : null}
    </div>
  );
}

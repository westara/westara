"use client";

import { SegmentedControl } from "@/components/ui/segmented-control";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";

const FLOWS = ["expense", "income"] as const;

/**
 * Type row of the budget sheets (rule, booking): a label left, a small
 * Expense · Income switch right. Pass `readOnly` to show the type as a fact.
 */
export function BudgetFlowSwitch({
  label,
  labelClassName,
  value,
  onChange,
  readOnly = false,
  readOnlyText,
}: {
  label: string;
  labelClassName: string;
  value: BudgetFlow;
  onChange: (flow: BudgetFlow) => void;
  readOnly?: boolean;
  /** Fact text when read-only. Defaults to the flow label. */
  readOnlyText?: string;
}) {
  const budgetCopy = useBudgetCopy();

  return (
    <div className="flex min-h-10 items-center justify-between gap-3">
      <span className={labelClassName}>{label}</span>
      {readOnly ? (
        <span className="text-sm text-muted-foreground">
          {readOnlyText ?? budgetCopy.flowLabel(value)}
        </span>
      ) : (
        <SegmentedControl
          size="compact"
          aria-label={label}
          value={value}
          options={FLOWS.map((flow) => ({
            value: flow,
            label: budgetCopy.flowLabel(flow),
          }))}
          onChange={onChange}
        />
      )}
    </div>
  );
}

"use client";

import { useBudgetCopy } from "@/hooks/use-budget-copy";
import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import { cn } from "@/lib/utils";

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
        <fieldset
          className="m-0 inline-flex rounded-lg border border-border/60 p-0.5"
          aria-label={label}
        >
          {FLOWS.map((flow) => (
            <button
              key={flow}
              type="button"
              aria-pressed={value === flow}
              className={cn(
                "captain-touch h-9 min-w-[5.5rem] rounded-md px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40 sm:h-8",
                value === flow
                  ? "bg-muted text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
              onClick={() => onChange(flow)}
            >
              {budgetCopy.flowLabel(flow)}
            </button>
          ))}
        </fieldset>
      )}
    </div>
  );
}

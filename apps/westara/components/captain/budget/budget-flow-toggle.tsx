"use client";

import { ArrowDownLeft, ArrowUpRight } from "lucide-react";

import { useBudgetCopy } from "@/hooks/use-budget-copy";
import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import { cn } from "@/lib/utils";

type BudgetFlowToggleProps = {
  value: BudgetFlow;
  onChange: (flow: BudgetFlow) => void;
  className?: string;
  variant?: "default" | "compact" | "readonly";
};

export function BudgetFlowToggle({
  value,
  onChange,
  className,
  variant = "default",
}: BudgetFlowToggleProps) {
  const budgetCopy = useBudgetCopy();
  const flowToggle = budgetCopy.flowToggle;

  if (variant === "readonly") {
    return (
      <div className={cn("flex min-w-0 items-center gap-2", className)}>
        <span
          className={cn(
            "inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-base font-medium md:min-h-0 md:py-1 md:text-sm",
            "border-border/60 bg-muted/30 text-muted-foreground",
          )}
        >
          {value === "income" ? (
            <ArrowDownLeft className="size-3" aria-hidden />
          ) : (
            <ArrowUpRight className="size-3" aria-hidden />
          )}
          {budgetCopy.flowLabel(value)}
        </span>
      </div>
    );
  }

  const isCompact = variant === "compact";

  return (
    <fieldset
      className={cn("budget-flow-toggle m-0 min-w-0 border-0 p-0", className)}
    >
      <legend className="sr-only">{flowToggle.legend}</legend>
      <div className="grid grid-cols-2 gap-2">
        {(["income", "expense"] as const).map((flow) => {
          const selected = value === flow;
          return (
            <button
              key={flow}
              type="button"
              onClick={() => onChange(flow)}
              aria-pressed={selected}
              className={cn(
                "budget-flow-toggle-btn captain-touch flex min-h-11 items-center justify-center gap-2 rounded-md border text-center transition-[border-color,background-color,color]",
                isCompact ? "px-3" : "flex-col gap-2 px-2.5 py-3.5",
                selected
                  ? "border-[var(--captain-gold)]/35 bg-[var(--captain-gold)]/10 text-foreground"
                  : "border-border/60 bg-card/30 text-muted-foreground hover:border-border hover:bg-muted/30 hover:text-foreground",
              )}
            >
              {!isCompact ? (
                <span
                  className={cn(
                    "flex size-10 items-center justify-center rounded-full transition-colors",
                    selected
                      ? "bg-[var(--captain-gold)]/20 text-[var(--captain-gold)]"
                      : "bg-muted/50",
                  )}
                >
                  {flow === "income" ? (
                    <ArrowDownLeft className="size-4" aria-hidden />
                  ) : (
                    <ArrowUpRight className="size-4" aria-hidden />
                  )}
                </span>
              ) : flow === "income" ? (
                <ArrowDownLeft className="size-3.5 shrink-0" aria-hidden />
              ) : (
                <ArrowUpRight className="size-3.5 shrink-0" aria-hidden />
              )}
              <span className="text-base font-semibold md:text-sm">
                {budgetCopy.flowLabel(flow)}
              </span>
              {!isCompact ? (
                <span className="captain-type-meta opacity-80">
                  {flow === "income"
                    ? flowToggle.incomeHint
                    : flowToggle.expenseHint}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

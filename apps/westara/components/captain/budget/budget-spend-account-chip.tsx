"use client";

import { X } from "lucide-react";

import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { cn } from "@/lib/utils";

type BudgetSpendAccountChipProps = {
  name: string;
  onClear: () => void;
};

/**
 * Active account scope. Sits on its own row above Jahr/Monat so a narrowed
 * Actuals page reads as a filter, not as a quiet badge on the title.
 */
export function BudgetSpendAccountChip({
  name,
  onClear,
}: BudgetSpendAccountChipProps) {
  const spend = useBudgetCopy().spendPage;
  const label = name.trim() || spend.transactionsNoun;

  return (
    <button
      type="button"
      data-testid="budget-spend-account-scope"
      className={cn(
        "captain-touch captain-focus-ring inline-flex h-11 max-w-full min-w-0 items-center gap-2 self-start rounded-full px-3.5",
        "bg-[var(--captain-gold)]/48 text-foreground",
        "ring-2 ring-inset ring-[var(--captain-gold)]",
        "transition-[background-color,transform] duration-captain-whisper ease-captain-calm",
        "hover:bg-[var(--captain-gold)]/58",
        "active:scale-[0.98] motion-reduce:active:scale-100",
        "md:h-10",
      )}
      onClick={onClear}
      aria-label={spend.accountFilterChipAria(label)}
      title={spend.accountFilterClearAria}
    >
      <span className="captain-type-label shrink-0 text-[var(--captain-gold)]">
        {spend.accountFilterLabel}
      </span>
      <span className="min-w-0 truncate text-[0.9375rem] font-semibold leading-none tracking-tight md:text-sm">
        {label}
      </span>
      <span
        className="h-4 w-px shrink-0 bg-[var(--captain-gold)]/55"
        aria-hidden
      />
      <X className="size-4 shrink-0 text-[var(--captain-gold)]" aria-hidden />
    </button>
  );
}

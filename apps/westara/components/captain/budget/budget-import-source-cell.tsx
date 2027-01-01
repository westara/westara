"use client";

import { useBudgetCopy } from "@/hooks/use-budget-copy";
import type { BudgetImportSourceDisplay } from "@/lib/captain/budget/budget-import-source-display-shared";
import { BUDGET_INBOX_ROW_ACCOUNT_CLASS } from "@/lib/captain/budget/budget-ui-shared";
import { cn } from "@/lib/utils";

type BudgetImportSourceCellProps = {
  display: BudgetImportSourceDisplay;
  className?: string;
  /** When true, render a single quiet mobile meta line. */
  compact?: boolean;
};

/**
 * Actuals Account column: assigned cash account (or custom run name).
 * Product first, holder and last four below it.
 * Bank/CSV lives in the tooltip and the inbox provenance chip.
 * Empty → em dash; never invent labels.
 */
export function BudgetImportSourceCell({
  display,
  className,
  compact = false,
}: BudgetImportSourceCellProps) {
  const spend = useBudgetCopy().spendPage;
  const kindLabel =
    display.kind === "bank"
      ? spend.importKindBank
      : display.kind === "csv"
        ? spend.importKindCsv
        : display.kind === "import"
          ? spend.importKindFile
          : null;
  const tooltip =
    [kindLabel, display.title].filter(Boolean).join(" · ") || undefined;
  const line = display.empty ? null : display.mobileLine;

  if (!compact && display.primary && display.secondary) {
    return (
      <div className={cn("min-w-0", className)} title={tooltip}>
        <p
          className={cn(
            "m-0",
            BUDGET_INBOX_ROW_ACCOUNT_CLASS,
            "text-foreground/85",
          )}
        >
          <span className="min-w-0 truncate">{display.primary}</span>
        </p>
        <p className="m-0 mt-0.5 truncate captain-type-meta text-muted-foreground tabular-nums">
          {display.secondary}
        </p>
      </div>
    );
  }

  return (
    <p
      className={cn(
        "m-0 truncate",
        compact
          ? "captain-type-meta text-muted-foreground/70"
          : cn(BUDGET_INBOX_ROW_ACCOUNT_CLASS, "text-muted-foreground"),
        className,
      )}
      title={tooltip}
      aria-hidden={display.empty || !line ? true : undefined}
    >
      {line || "—"}
    </p>
  );
}

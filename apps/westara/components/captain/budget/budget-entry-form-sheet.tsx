"use client";

import type { BudgetEntryFormSheetProps } from "@/components/captain/budget/budget-entry-form-content";
import { BudgetEntryFormContent } from "@/components/captain/budget/budget-entry-form-content";
import { BudgetSheet } from "@/components/captain/budget/budget-sheet-shell";

export function BudgetEntryFormSheet({
  open,
  mode,
  focus,
  defaultFlow = "expense",
  entry,
  defaultYear,
  defaultMonth,
  prefill = null,
  focusPlanned = false,
  forecastRows,
  newLineOnly = false,
  reclassifyLine = null,
  onOpenChange,
  onCreated,
  onUpdated,
  onBulkApplied,
  onDeleted,
  onReclassified,
}: BudgetEntryFormSheetProps) {
  const formKey =
    mode === "edit" && entry
      ? `edit-${entry.id}-${defaultMonth}`
      : `create-${focus}-${defaultFlow}-${defaultYear}-${defaultMonth}-${prefill?.category ?? "new"}`;

  return (
    <BudgetSheet open={open} onOpenChange={onOpenChange} dismiss="drag">
      {open ? (
        <BudgetEntryFormContent
          key={formKey}
          mode={mode}
          focus={focus}
          defaultFlow={defaultFlow}
          entry={entry}
          defaultYear={defaultYear}
          defaultMonth={defaultMonth}
          prefill={prefill}
          focusPlanned={focusPlanned}
          forecastRows={forecastRows}
          newLineOnly={newLineOnly}
          reclassifyLine={reclassifyLine}
          onOpenChange={onOpenChange}
          onCreated={onCreated}
          onUpdated={onUpdated}
          onBulkApplied={onBulkApplied}
          onDeleted={onDeleted}
          onReclassified={onReclassified}
        />
      ) : null}
    </BudgetSheet>
  );
}

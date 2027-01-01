"use client";

import { useState } from "react";

import { BudgetDraftFromActualsPanel } from "@/components/captain/budget/budget-draft-from-actuals-panel";
import {
  BudgetSheet,
  BudgetSheetBody,
  BudgetSheetHeader,
} from "@/components/captain/budget/budget-sheet-shell";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import {
  canOpenBudgetDraftFromActuals,
  isBudgetDraftNextYear,
  resolveBudgetDraftTargetYear,
} from "@/lib/captain/budget/budget-draft-from-actuals-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";

type BudgetDraftFromActualsSheetProps = {
  year: number;
  rows: BudgetEntryRow[];
  currentYear: number;
  currentMonth: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onApplied: (entries: BudgetEntryRow[], year: number) => void;
  onRequestClearYear?: (year: number) => void;
};

export function BudgetDraftFromActualsSheet({
  year,
  rows,
  currentYear,
  currentMonth,
  open,
  onOpenChange,
  onApplied,
  onRequestClearYear,
}: BudgetDraftFromActualsSheetProps) {
  const copy = useBudgetCopy();
  const draft = copy.draftFromActuals;
  const [draftYear, setDraftYear] = useState(() =>
    resolveBudgetDraftTargetYear(year, currentYear),
  );

  const now = { year: currentYear, month: currentMonth };
  if (!canOpenBudgetDraftFromActuals(rows, year, now)) return null;

  const nextYear = isBudgetDraftNextYear(draftYear, currentYear);
  const subtitle = nextYear
    ? draft.sheetDescriptionNextYear
    : draft.sheetDescription;

  return (
    <BudgetSheet
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen) {
          setDraftYear(resolveBudgetDraftTargetYear(year, currentYear));
        }
        onOpenChange(nextOpen);
      }}
      wide
      dismiss="drag"
    >
      <BudgetSheetHeader title={draft.title(draftYear)} subtitle={subtitle} />
      <BudgetSheetBody className="py-4">
        <BudgetDraftFromActualsPanel
          embedded
          year={draftYear}
          onYearChange={setDraftYear}
          rows={rows}
          currentYear={currentYear}
          currentMonth={currentMonth}
          onApplied={(entries) => onApplied(entries, draftYear)}
          onRequestClearYear={onRequestClearYear}
          onAppliedSuccess={() => onOpenChange(false)}
        />
      </BudgetSheetBody>
    </BudgetSheet>
  );
}

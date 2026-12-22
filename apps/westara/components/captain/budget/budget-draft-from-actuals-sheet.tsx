"use client";

import { CalendarRange } from "lucide-react";
import { useMemo, useState } from "react";

import { BudgetDraftFromActualsPanel } from "@/components/captain/budget/budget-draft-from-actuals-panel";
import {
  BudgetSheet,
  BudgetSheetBody,
  BudgetSheetHeader,
} from "@/components/captain/budget/budget-sheet-shell";
import { Button } from "@/components/ui/button";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import {
  budgetDraftToolbarBadge,
  canOpenBudgetDraftFromActuals,
  isBudgetDraftNextYear,
  resolveBudgetDraftTargetYear,
} from "@/lib/captain/budget/budget-draft-from-actuals-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";
import { CAPTAIN_TOOLBAR_ICON_TRIGGER_CLASS } from "@/lib/captain/core/toolbar-ui-shared";
import { cn } from "@/lib/utils";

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

export function BudgetDraftFromActualsToolbarButton({
  year,
  rows,
  onClick,
  className,
}: {
  year: number;
  rows: BudgetEntryRow[];
  onClick: () => void;
  className?: string;
}) {
  const toolbarBadge = useMemo(
    () => budgetDraftToolbarBadge(rows, year),
    [rows, year],
  );

  const forecastPage = useBudgetCopy().forecastPage;

  if (!canOpenBudgetDraftFromActuals(rows, year, year)) return null;

  const label = forecastPage.buildPlanToolbar;
  const aria = forecastPage.buildPlanToolbarAria(year);
  const title = toolbarBadge ? `${label} · ${toolbarBadge}` : label;

  return (
    <Button
      type="button"
      variant="outline"
      size="icon-sm"
      className={cn(
        CAPTAIN_TOOLBAR_ICON_TRIGGER_CLASS,
        "captain-touch p-0",
        className,
      )}
      onClick={onClick}
      aria-label={aria}
      title={title}
    >
      <CalendarRange className="size-4" aria-hidden />
    </Button>
  );
}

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

  if (!canOpenBudgetDraftFromActuals(rows, year, currentYear)) return null;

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

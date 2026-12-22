"use client";

import { Label } from "@/components/ui/label";
import type { BudgetCopy } from "@/hooks/use-budget-copy";
import {
  BUDGET_ENTRY_KINDS,
  BUDGET_RECURRENCES,
  type BudgetEntryKind,
  type BudgetFlow,
  type BudgetRecurrence,
  usesRecurrenceSchedule,
} from "@/lib/captain/budget/budget-categories-shared";

type BudgetEntryClassificationFieldsProps = {
  formId: string;
  flow: BudgetFlow;
  entryKind: BudgetEntryKind;
  recurrence: BudgetRecurrence | null;
  onEntryKindChange: (kind: BudgetEntryKind) => void;
  onRecurrenceChange: (recurrence: BudgetRecurrence) => void;
  copy: BudgetCopy;
  disabled?: boolean;
};

export function BudgetEntryClassificationFields({
  formId,
  flow,
  entryKind,
  recurrence,
  onEntryKindChange,
  onRecurrenceChange,
  copy,
  disabled = false,
}: BudgetEntryClassificationFieldsProps) {
  const labelClass =
    "budget-form-label text-xs font-medium tracking-normal normal-case";

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="budget-form-field">
        <Label htmlFor={`${formId}-entry-kind`} className={labelClass}>
          {flow === "income" ? copy.form.incomeType : copy.form.billType}
        </Label>
        <select
          id={`${formId}-entry-kind`}
          name="entryKind"
          aria-label={
            flow === "income"
              ? copy.form.incomeTypeAria
              : copy.form.billTypeAria
          }
          className="budget-form-select captain-touch h-11 w-full"
          value={entryKind}
          onChange={(e) => onEntryKindChange(e.target.value as BudgetEntryKind)}
          disabled={disabled}
        >
          {BUDGET_ENTRY_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {copy.entryKindLabel(kind, flow)}
            </option>
          ))}
        </select>
      </div>

      {usesRecurrenceSchedule(entryKind, recurrence) ? (
        <div className="budget-form-field">
          <Label htmlFor={`${formId}-recurrence`} className={labelClass}>
            {copy.form.schedule}
          </Label>
          <select
            id={`${formId}-recurrence`}
            name="recurrence"
            aria-label={copy.form.scheduleAria}
            className="budget-form-select captain-touch h-11 w-full"
            value={recurrence ?? "monthly"}
            onChange={(e) =>
              onRecurrenceChange(e.target.value as BudgetRecurrence)
            }
            disabled={disabled}
          >
            {BUDGET_RECURRENCES.map((value) => (
              <option key={value} value={value}>
                {copy.recurrenceLabel(value)}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <div className="hidden sm:block" aria-hidden />
      )}
    </div>
  );
}

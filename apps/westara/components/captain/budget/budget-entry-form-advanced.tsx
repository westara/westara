"use client";

import { ChevronDown } from "lucide-react";
import type { Dispatch, ReactNode, SetStateAction } from "react";
import type {
  BudgetEntryFormSheetProps,
  BudgetEntryFormValues,
} from "@/components/captain/budget/budget-entry-form-values";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { BudgetCopy } from "@/hooks/use-budget-copy";
import { usesRecurrenceSchedule } from "@/lib/captain/budget/budget-categories-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";

export function BudgetEntryFormAdvanced({
  showAdvanced,
  setShowAdvanced,
  copy,
  showInlineClassification,
  isRollupRow,
  classificationFields,
  isReclassifying,
  classificationChanged,
  focus,
  formId,
  reclassMode,
  setReclassMode,
  mode,
  formLabelClass,
  isFullYearApply,
  values,
  setValues,
  monthOptions,
  entry,
  setDeleteDialogOpen,
}: {
  showAdvanced: boolean;
  setShowAdvanced: (open: boolean) => void;
  copy: BudgetCopy;
  showInlineClassification: boolean;
  isRollupRow: boolean;
  classificationFields: ReactNode;
  isReclassifying: boolean;
  classificationChanged: boolean;
  focus: BudgetEntryFormSheetProps["focus"];
  formId: string;
  reclassMode: "migrate" | "this-only";
  setReclassMode: (mode: "migrate" | "this-only") => void;
  mode: BudgetEntryFormSheetProps["mode"];
  formLabelClass: string;
  isFullYearApply: boolean;
  values: BudgetEntryFormValues;
  setValues: Dispatch<SetStateAction<BudgetEntryFormValues>>;
  monthOptions: { value: string; label: string }[];
  entry: BudgetEntryRow | null;
  setDeleteDialogOpen: (open: boolean) => void;
}) {
  return (
    <details
      className="budget-form-advanced captain-disclosure group"
      open={showAdvanced}
      onToggle={(e) => setShowAdvanced((e.target as HTMLDetailsElement).open)}
    >
      <summary className="captain-type-meta captain-touch flex min-h-11 cursor-pointer list-none items-center gap-1.5 py-2 font-medium text-muted-foreground/70 transition-colors hover:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/35 sm:min-h-10 [&::-webkit-details-marker]:hidden">
        <ChevronDown
          className="size-3.5 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none"
          aria-hidden
        />
        {copy.form.advanced}
      </summary>
      <div className="captain-disclosure__panel">
        <div className="budget-form-advanced__body">
          {/* Create (plan or spend) and non-inline paths: override defaults here. */}
          {!showInlineClassification && !isRollupRow
            ? classificationFields
            : null}

          {(isReclassifying || classificationChanged) &&
          focus === "forecast" ? (
            <div className="rounded border border-amber-500/40 bg-amber-500/5 p-2.5 captain-type-meta">
              <div className="font-medium text-amber-600 dark:text-amber-400">
                {copy.form.reclassCalloutTitle}
              </div>
              <div className="mt-1 text-muted-foreground">
                {copy.form.reclassCalloutBody}
              </div>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 captain-type-meta">
                <label className="captain-touch inline-flex min-h-11 cursor-pointer items-center gap-1.5 md:min-h-0">
                  <input
                    type="radio"
                    name={`${formId}-reclass-mode`}
                    checked={reclassMode === "migrate"}
                    onChange={() => setReclassMode("migrate")}
                  />
                  <span>{copy.form.reclassMigrateWhole}</span>
                </label>
                <label className="captain-touch inline-flex min-h-11 cursor-pointer items-center gap-1.5 md:min-h-0">
                  <input
                    type="radio"
                    name={`${formId}-reclass-mode`}
                    checked={reclassMode === "this-only"}
                    onChange={() => setReclassMode("this-only")}
                  />
                  <span>{copy.form.reclassThisPeriodOnly}</span>
                </label>
              </div>
            </div>
          ) : null}

          {mode === "edit" && focus === "forecast" ? null : (
            <div className="grid grid-cols-2 items-end gap-3">
              <div className="budget-form-field">
                <Label htmlFor={`${formId}-year`} className={formLabelClass}>
                  {copy.form.year}
                </Label>
                <Input
                  id={`${formId}-year`}
                  name="year"
                  className="budget-form-input h-11 py-0 font-mono tabular-nums"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={4}
                  value={values.year}
                  onChange={(e) =>
                    setValues((prev) => ({
                      ...prev,
                      year: e.target.value,
                    }))
                  }
                />
              </div>
              <div className="budget-form-field">
                <Label htmlFor={`${formId}-month`} className={formLabelClass}>
                  {isFullYearApply ? copy.form.monthStart : copy.form.month}
                </Label>
                <select
                  id={`${formId}-month`}
                  name="month"
                  aria-label={
                    isFullYearApply ? copy.form.monthStart : copy.form.month
                  }
                  className="budget-form-select captain-touch h-11"
                  value={values.month}
                  onChange={(e) =>
                    setValues((prev) => ({
                      ...prev,
                      month: e.target.value,
                    }))
                  }
                >
                  {monthOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {focus === "forecast" &&
          usesRecurrenceSchedule(values.entryKind, values.recurrence) ? (
            <p className="budget-form-hint">
              {copy.form.amountIs(
                copy
                  .recurrenceAmountLabel(
                    values.recurrence ?? "monthly",
                    values.flow,
                  )
                  .toLowerCase(),
              )}
            </p>
          ) : null}

          <div className="budget-form-field">
            <Label htmlFor={`${formId}-notes`} className={formLabelClass}>
              {copy.form.notes}
            </Label>
            <Textarea
              id={`${formId}-notes`}
              name="notes"
              className="budget-form-textarea min-h-[3.5rem]"
              value={values.notes}
              onChange={(e) =>
                setValues((prev) => ({ ...prev, notes: e.target.value }))
              }
              placeholder={copy.form.notesPlaceholder}
              autoComplete="off"
              enterKeyHint="done"
            />
          </div>

          {mode === "edit" && entry && focus !== "forecast" ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="captain-touch h-11 w-full justify-start px-0 text-[var(--captain-crimson)] hover:bg-transparent hover:text-[var(--captain-crimson)] sm:h-9"
              onClick={() => setDeleteDialogOpen(true)}
            >
              {copy.form.deleteLine}
            </Button>
          ) : null}
        </div>
      </div>
    </details>
  );
}

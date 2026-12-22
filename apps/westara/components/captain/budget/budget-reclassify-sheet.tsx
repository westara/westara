"use client";

import { useState } from "react";
import {
  BudgetSheet,
  BudgetSheetFooter,
  BudgetSheetFooterSplit,
  BudgetSheetHeader,
} from "@/components/captain/budget/budget-sheet-shell";
import { Label } from "@/components/ui/label";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import {
  BUDGET_APPLY_SCOPES,
  type BudgetApplyScope,
} from "@/lib/captain/budget/budget-apply-scope-shared";
import {
  BUDGET_ENTRY_KINDS,
  BUDGET_RECURRENCES,
  type BudgetEntryKind,
  type BudgetRecurrence,
  usesRecurrenceSchedule,
} from "@/lib/captain/budget/budget-categories-shared";
import { earliestMonthWithAmount } from "@/lib/captain/budget/budget-forecast-cell-shared";
import { reclassifyBudgetLineClient } from "@/lib/captain/budget/budget-reclassify-client-shared";
import type {
  BudgetEntryRow,
  YearForecastLine,
} from "@/lib/captain/budget/budget-shared";
import { toast } from "@/lib/captain/toast/captain-toast";

import { withBusy } from "@/lib/react/with-busy-shared";

type BudgetReclassifySheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  line: YearForecastLine;
  year: number;
  onReclassified?: (result: {
    moved: number;
    deleted: number;
    entries?: BudgetEntryRow[];
    line?: YearForecastLine;
  }) => void;
};

/**
 * Lightweight sheet for changing Rechnungstyp (entryKind) and Rhythmus (recurrence)
 * on an existing budget forecast line.
 *
 * - Opens from the line menu (⋯) for a pure classification change.
 * - Reuses the existing `reclassifyBudgetLineClient` → `migrateBudgetLineClassification`
 *   (no duplication of migration logic; transactional via withUserDb, skips rollups,
 *   carries planned/notes/actual, replace-on-conflict for new key, uses resolveApplyScopeMonths).
 * - Defaults to full_year scope (recommended for whole-line reclass).
 * - Does not affect cell-edit reclassMode inside BudgetEntryFormSheet.
 * - On success calls the caller's onReclassified (which filters old key + merges entries)
 *   so the year table shows one clean line under the new classification.
 */
export function BudgetReclassifySheet({
  open,
  onOpenChange,
  line,
  year,
  onReclassified,
}: BudgetReclassifySheetProps) {
  const budgetCopy = useBudgetCopy();
  const grid = budgetCopy.forecastGrid;
  const formCopy = budgetCopy.form; // reuse billType / schedule labels

  const [newKind, setNewKind] = useState<BudgetEntryKind>(line.entryKind);
  const [newRecurrence, setNewRecurrence] = useState<BudgetRecurrence>(
    (line.recurrence ?? "monthly") as BudgetRecurrence,
  );
  const [scope, setScope] = useState<BudgetApplyScope>("full_year");
  const [saving, setSaving] = useState(false);

  const categoryLabel = budgetCopy.categoryLabel(line.category);
  const showRecurrence = usesRecurrenceSchedule(newKind, newRecurrence);
  const formId = "reclassify-form";

  // Variable lines share a key with optional auto-rollup rows. Server migrate
  // already skips rollup markers and rows with actual > 0 — plan-only months move.
  const mayIncludeRollupMonths =
    line.entryKind === "variable" && (line.recurrence ?? "") === "";

  /**
   * Month + rest_of_year scopes need a real anchor. Without it the server defaults
   * to month=1, so "this month only" silently migrated January and "rest of year"
   * behaved like full year.
   */
  const scopeAnchorMonth =
    earliestMonthWithAmount(line) ?? new Date().getMonth() + 1;

  async function handleMigrate() {
    await withBusy(setSaving, async () => {
      try {
        const result = await reclassifyBudgetLineClient({
          year,
          category: line.category,
          flow: line.flow,
          entryKind: line.entryKind,
          recurrence: line.recurrence,
          newKind,
          newRecurrence: showRecurrence ? newRecurrence : null,
          scope,
          month: scopeAnchorMonth,
        });

        onReclassified?.({
          moved: result.moved,
          deleted: result.deleted,
          entries: result.entries,
          line,
        });

        const successMsg = grid.reclassifySheet?.success
          ? grid.reclassifySheet.success(result.moved)
          : `Classification changed. ${result.moved} months migrated.`;
        toast.success(successMsg);

        onOpenChange(false);
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : budgetCopy.toast.couldNotUpdate,
        );
      }
    });
  }

  return (
    <BudgetSheet open={open} onOpenChange={onOpenChange} dismiss="drag">
      <BudgetSheetHeader
        title={grid.reclassifySheet?.title ?? "Change classification"}
        subtitle={
          grid.reclassifySheet?.subtitle?.(categoryLabel) ?? categoryLabel
        }
      />

      <form
        id={formId}
        onSubmit={(e) => {
          e.preventDefault();
          void handleMigrate();
        }}
      >
        <div className="budget-form-body flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-y-contain px-5 py-4">
          {/* Rechnungstyp */}
          <div className="space-y-1.5">
            <Label htmlFor={`${formId}-kind`} className="budget-form-label">
              {grid.reclassifySheet?.billType ?? formCopy.billType}
            </Label>
            <select
              id={`${formId}-kind`}
              className="budget-form-select budget-form-select--compact w-full"
              value={newKind}
              onChange={(e) => {
                const k = e.target.value as BudgetEntryKind;
                setNewKind(k);
                if (k === "fixed") {
                  setNewRecurrence((prev) => prev || "monthly");
                }
              }}
              aria-label={formCopy.billTypeAria}
            >
              {BUDGET_ENTRY_KINDS.map((k) => (
                <option key={k} value={k}>
                  {budgetCopy.entryKindLabel(k, line.flow)}
                </option>
              ))}
            </select>
            {mayIncludeRollupMonths ? (
              <p className="captain-type-meta text-muted-foreground">
                Months with Istwerte from transactions stay on the variable
                rollup row; only plan-only months migrate.
              </p>
            ) : null}
          </div>

          {/* Rhythmus (only for fixed) */}
          {showRecurrence && (
            <div className="space-y-1.5">
              <Label htmlFor={`${formId}-rec`} className="budget-form-label">
                {grid.reclassifySheet?.schedule ?? formCopy.schedule}
              </Label>
              <select
                id={`${formId}-rec`}
                className="budget-form-select budget-form-select--compact w-full"
                value={newRecurrence}
                onChange={(e) =>
                  setNewRecurrence(e.target.value as BudgetRecurrence)
                }
                aria-label={formCopy.scheduleAria}
              >
                {BUDGET_RECURRENCES.map((r) => (
                  <option key={r} value={r}>
                    {budgetCopy.recurrenceLabel(r)}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Scope */}
          <div className="space-y-1.5">
            <Label className="budget-form-label">
              {grid.reclassifySheet?.scopeLegend ?? formCopy.applyScopeLegend}
            </Label>
            <div className="space-y-1.5 rounded-md border border-border/50 bg-muted/10 p-3 text-sm">
              {BUDGET_APPLY_SCOPES.map((s) => {
                const label =
                  s === "full_year"
                    ? "Full year (recommended)"
                    : s === "rest_of_year"
                      ? "Rest of year"
                      : "This month only";
                return (
                  <label key={s} className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="reclass-scope"
                      checked={scope === s}
                      onChange={() => setScope(s)}
                    />
                    <span>{label}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Callout */}
          <p className="captain-type-meta leading-snug text-muted-foreground">
            {grid.reclassifySheet?.callout ??
              "This migrates the planned amounts (and notes) for the chosen scope to the new bill type / schedule. Rollups and actuals are not affected. On conflicts the new classification replaces the value."}
          </p>
        </div>
      </form>

      <BudgetSheetFooter>
        <BudgetSheetFooterSplit
          cancelLabel={formCopy.cancel}
          onCancel={() => onOpenChange(false)}
          submitLabel={grid.reclassifySheet?.confirm ?? "Migrate"}
          savingLabel="Migrating…"
          saving={saving}
          formId={formId}
          disabled={saving}
        />
      </BudgetSheetFooter>
    </BudgetSheet>
  );
}

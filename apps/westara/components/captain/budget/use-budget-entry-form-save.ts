"use client";

import type { RefObject } from "react";
import {
  type BudgetEntryFormSheetProps,
  type BudgetEntryFormValues,
  budgetEntriesUrl,
} from "@/components/captain/budget/budget-entry-form-values";
import type { BudgetCopy } from "@/hooks/use-budget-copy";
import type { useBudgetCustomCategories } from "@/hooks/use-budget-custom-categories";
import type { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import type { useUndoStack } from "@/hooks/use-undo-stack";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { trackBudgetCreatedIfSaved } from "@/lib/captain/analytics/umami-event-client";
import type { BudgetApplyScope } from "@/lib/captain/budget/budget-apply-scope-shared";
import {
  type BudgetEntryKind,
  type BudgetRecurrence,
  usesRecurrenceSchedule,
} from "@/lib/captain/budget/budget-categories-shared";
import {
  type resolveApplyScopePersistClassification,
  resolveBudgetFormSubmitCategory,
} from "@/lib/captain/budget/budget-entry-form-shared";
import type { ForecastLineRef } from "@/lib/captain/budget/budget-forecast-cell-shared";
import { reclassifyBudgetLineClient } from "@/lib/captain/budget/budget-reclassify-client-shared";
import { isBudgetTransactionRollupEntry } from "@/lib/captain/budget/budget-rollup-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";

export function useBudgetEntryFormSave({
  entry,
  mode,
  focus,
  values,
  saving,
  setSaving,
  submittingRef,
  isCustomCategory,
  customCategoryInput,
  copy,
  persistNewCategories,
  parseAmount,
  showApplyScope,
  applyScope,
  toastCaptainError,
  onCreated,
  onUpdated,
  onBulkApplied,
  onDeleted,
  onReclassified,
  onOpenChange,
  reclassMode,
  isReclassifying,
  classificationChanged,
  isRollupRow,
  originalEntryKind,
  originalRecurrence,
  reclassifyLine,
  persistClassification,
  existingEntryForCurrentSelection,
  push,
  setDeleteDialogOpen,
}: {
  entry: BudgetEntryRow | null;
  mode: BudgetEntryFormSheetProps["mode"];
  focus: BudgetEntryFormSheetProps["focus"];
  values: BudgetEntryFormValues;
  saving: boolean;
  setSaving: (busy: boolean) => void;
  submittingRef: RefObject<boolean>;
  isCustomCategory: boolean;
  customCategoryInput: string;
  copy: BudgetCopy;
  persistNewCategories: ReturnType<
    typeof useBudgetCustomCategories
  >["persistNewCategories"];
  parseAmount: (raw: string, field: string) => number | null;
  showApplyScope: boolean;
  applyScope: BudgetApplyScope;
  toastCaptainError: ReturnType<
    typeof useCaptainErrorToast
  >["toastCaptainError"];
  onCreated: BudgetEntryFormSheetProps["onCreated"];
  onUpdated: BudgetEntryFormSheetProps["onUpdated"];
  onBulkApplied: BudgetEntryFormSheetProps["onBulkApplied"];
  onDeleted: BudgetEntryFormSheetProps["onDeleted"];
  onReclassified: BudgetEntryFormSheetProps["onReclassified"];
  onOpenChange: BudgetEntryFormSheetProps["onOpenChange"];
  reclassMode: "migrate" | "this-only";
  isReclassifying: boolean;
  classificationChanged: boolean;
  isRollupRow: boolean;
  originalEntryKind: BudgetEntryKind;
  originalRecurrence: BudgetRecurrence | null;
  reclassifyLine: ForecastLineRef | null;
  persistClassification: ReturnType<
    typeof resolveApplyScopePersistClassification
  >;
  existingEntryForCurrentSelection: BudgetEntryRow | null;
  push: ReturnType<typeof useUndoStack>["push"];
  setDeleteDialogOpen: (open: boolean) => void;
}) {
  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Sync re-entry guard: `saving` alone leaves a window before re-render.
    if (submittingRef.current || saving) return;
    const category = resolveBudgetFormSubmitCategory({
      isCustomCategory,
      customLabel: customCategoryInput,
      category: values.category,
    });
    if (!category) {
      toast.error(copy.toast.pickCategory);
      return;
    }

    async function persistCustomCategoryIfNeeded() {
      await persistNewCategories([
        {
          label: category,
          flow: values.flow,
          defaultKind: values.entryKind,
          defaultRecurrence: usesRecurrenceSchedule(
            values.entryKind,
            values.recurrence,
          )
            ? (values.recurrence ?? "monthly")
            : "monthly",
        },
      ]);
    }

    const year = Number(values.year);
    const month = Number(values.month);
    if (
      !Number.isInteger(year) ||
      !Number.isInteger(month) ||
      year < 1990 ||
      year > 2100 ||
      month < 1 ||
      month > 12
    ) {
      toast.error(copy.toast.checkYearMonth);
      return;
    }

    const planned = parseAmount(values.planned, "planned");
    const actual = parseAmount(values.actual, "actual");
    if (planned == null || actual == null) return;

    const payload = {
      year,
      month,
      flow: values.flow,
      category,
      entryKind: values.entryKind,
      recurrence: usesRecurrenceSchedule(values.entryKind, values.recurrence)
        ? values.recurrence
        : null,
      planned,
      actual,
      notes: values.notes.trim() || null,
    };

    const useBulkApply =
      focus === "forecast" && showApplyScope && applyScope !== "month";

    async function applyPlannedScope(args: {
      entryKind: BudgetEntryKind;
      recurrence: BudgetRecurrence | null;
      entryId?: string;
    }): Promise<BudgetEntryRow[] | null> {
      try {
        const data = await captainFetchJson<{ entries?: BudgetEntryRow[] }>(
          budgetEntriesUrl("/api/budget/entries/apply-scope"),
          {
            method: "POST",
            body: JSON.stringify({
              year,
              month,
              flow: values.flow,
              category,
              entryKind: args.entryKind,
              recurrence: args.recurrence,
              scope: applyScope,
              planned,
              notes: values.notes.trim() || null,
              entryId: args.entryId,
            }),
          },
        );
        if (!data.entries?.length) {
          toast.error(copy.toast.couldNotSave);
          return null;
        }
        return data.entries;
      } catch (err) {
        toastCaptainError(copy.toast.couldNotSave, err);
        return null;
      }
    }

    function notifyBulkApplied(entries: BudgetEntryRow[]) {
      if (onBulkApplied) {
        onBulkApplied(entries);
        return;
      }
      // FAB / surfaces without bulk merge still need local updates.
      for (const row of entries) {
        onUpdated(row);
      }
    }

    // Reclassify migrate path (from menu or when user chose "migrate whole line")
    const shouldMigrateWhole =
      onReclassified &&
      reclassMode === "migrate" &&
      (isReclassifying || (classificationChanged && !isRollupRow));

    submittingRef.current = true;
    if (shouldMigrateWhole) {
      await withBusy(setSaving, async () => {
        try {
          const newRecurrence = usesRecurrenceSchedule(
            values.entryKind,
            values.recurrence,
          )
            ? values.recurrence
            : null;
          const reclassRes = await reclassifyBudgetLineClient({
            year,
            category: values.category,
            flow: values.flow,
            entryKind: originalEntryKind,
            recurrence: originalRecurrence,
            newKind: values.entryKind,
            newRecurrence,
            scope: applyScope,
            month,
          });
          // Reclassify carries each row's prior planned. Only re-apply the form
          // amount when the captain explicitly multi-month fills, or changes the
          // amount on a single-month migrate — never flatten mixed months.
          const plannedChanged =
            entry != null ? planned !== entry.planned : planned > 0;
          const shouldReapplyPlanned =
            focus === "forecast" &&
            (useBulkApply || (applyScope === "month" && plannedChanged));
          let plannedEntries = reclassRes.entries ?? [];
          if (shouldReapplyPlanned) {
            const reapplied = await applyPlannedScope({
              entryKind: values.entryKind,
              recurrence: newRecurrence,
            });
            if (!reapplied) return;
            plannedEntries = reapplied;
          }
          onReclassified({
            moved: reclassRes.moved,
            deleted: reclassRes.deleted,
            entries: plannedEntries,
            line: reclassifyLine ?? undefined,
          });
          toast.success(
            reclassRes.moved > 0
              ? copy.form.toastLineReclassified(reclassRes.moved)
              : copy.form.toastLineClassificationUpdated,
          );
          onOpenChange(false);
        } catch (error) {
          toast.error(
            error instanceof Error ? error.message : copy.toast.couldNotUpdate,
          );
        }
      });
      submittingRef.current = false;
      return;
    }

    await withBusy(setSaving, async () => {
      try {
        await persistCustomCategoryIfNeeded();
        if (useBulkApply) {
          const entries = await applyPlannedScope({
            entryKind: persistClassification.entryKind,
            recurrence: persistClassification.recurrence,
            entryId: entry?.id,
          });
          if (!entries) return;
          notifyBulkApplied(entries);
          toast.success(
            entries.length === 1
              ? copy.toast.saved
              : copy.toast.bulkUpdated(entries.length),
          );
          onOpenChange(false);
          return;
        }

        if (mode === "create") {
          const targetEntry =
            existingEntryForCurrentSelection?.category === category
              ? existingEntryForCurrentSelection
              : null;
          if (targetEntry) {
            // Update existing month entry for this line (e.g. via FAB on existing category+month).
            // Avoids bogus "line already exists" error — user just wants to set the planned value.
            const patchBody = isBudgetTransactionRollupEntry(targetEntry)
              ? { planned, notes: values.notes.trim() || null }
              : payload;
            const data = await captainFetchJson<{ entry?: BudgetEntryRow }>(
              budgetEntriesUrl(`/api/budget/entries/${targetEntry.id}`),
              {
                method: "PATCH",
                body: JSON.stringify(patchBody),
              },
            );
            if (!data.entry) {
              toast.error(copy.toast.couldNotSave);
              return;
            }
            const updated = data.entry;
            onUpdated(updated);
            push({
              id: crypto.randomUUID(),
              label: `Edit ${updated.category}`,
              payload: { priorEntry: targetEntry, updated },
              undo: async () => {
                // simple undo would require prior values; for simplicity just refresh via parent
              },
              redo: async () => {
                await captainFetchJson(
                  budgetEntriesUrl(`/api/budget/entries/${targetEntry.id}`),
                  {
                    method: "PATCH",
                    body: JSON.stringify(payload),
                  },
                );
                onUpdated(updated); // approx
              },
            });
            onOpenChange(false);
            return;
          }

          // Normal create for a new month on a (possibly new) line
          const data = await captainFetchJson<{ entry?: BudgetEntryRow }>(
            budgetEntriesUrl(),
            {
              method: "POST",
              body: JSON.stringify(payload),
            },
          );
          if (!data.entry) {
            toast.error(copy.toast.couldNotSave);
            return;
          }
          const saved = data.entry;
          trackBudgetCreatedIfSaved(saved);
          onCreated(saved);
          push({
            id: crypto.randomUUID(),
            label: `Budget ${saved.category}`,
            payload: saved,
            undo: async () => {
              await captainFetchJson(
                budgetEntriesUrl(`/api/budget/entries/${saved.id}`),
                { method: "DELETE" },
              );
              onDeleted(saved.id);
            },
            redo: async () => {
              const redoData = await captainFetchJson<{
                entry?: BudgetEntryRow;
              }>(budgetEntriesUrl(), {
                method: "POST",
                body: JSON.stringify(payload),
              });
              if (redoData.entry) onCreated(redoData.entry);
            },
          });
          onOpenChange(false);
          return;
        }

        if (!entry) {
          return;
        }
        const priorEntry = entry;
        const editPayload =
          isRollupRow && focus === "forecast"
            ? {
                planned,
                notes: values.notes.trim() || null,
              }
            : payload;
        const data = await captainFetchJson<{ entry?: BudgetEntryRow }>(
          budgetEntriesUrl(`/api/budget/entries/${entry.id}`),
          {
            method: "PATCH",
            body: JSON.stringify(editPayload),
          },
        );
        if (!data.entry) {
          toast.error(copy.toast.couldNotUpdate);
          return;
        }
        const updated = data.entry;
        onUpdated(updated);
        push({
          id: crypto.randomUUID(),
          label: `Edit ${priorEntry.category}`,
          payload: { priorEntry, updated },
          undo: async () => {
            const undoData = await captainFetchJson<{ entry?: BudgetEntryRow }>(
              budgetEntriesUrl(`/api/budget/entries/${priorEntry.id}`),
              {
                method: "PATCH",
                body: JSON.stringify({
                  year: priorEntry.year,
                  month: priorEntry.month,
                  flow: priorEntry.flow,
                  category: priorEntry.category,
                  entryKind: priorEntry.entryKind,
                  recurrence: priorEntry.recurrence,
                  planned: priorEntry.planned,
                  actual: priorEntry.actual,
                  notes: priorEntry.notes,
                }),
              },
            );
            if (undoData.entry) onUpdated(undoData.entry);
          },
          redo: async () => {
            const redoData = await captainFetchJson<{ entry?: BudgetEntryRow }>(
              budgetEntriesUrl(`/api/budget/entries/${priorEntry.id}`),
              {
                method: "PATCH",
                body: JSON.stringify(payload),
              },
            );
            if (redoData.entry) onUpdated(redoData.entry);
          },
        });
        onOpenChange(false);
      } catch (error) {
        toastCaptainError(copy.toast.somethingWrong, error);
      }
    });
    submittingRef.current = false;
  }

  async function handleDelete() {
    if (!entry) return;
    const removed = entry;
    await withBusy(setSaving, async () => {
      try {
        await captainFetchJson(
          budgetEntriesUrl(`/api/budget/entries/${entry.id}`),
          { method: "DELETE" },
        );

        // Server protects rollup marker rows (never deletes them, zeros planned).
        // Update local state to planned=0 so the Istwerte actual carrier row
        // (and its actual) stays visible in cards/KPIs on /budget/spend.
        if (isRollupRow) {
          const zeroed: BudgetEntryRow = {
            ...removed,
            planned: 0,
            variance: removed.actual - 0,
          };
          onUpdated(zeroed);
        } else {
          onDeleted(entry.id);
        }

        push({
          id: crypto.randomUUID(),
          label: `Delete ${removed.category}`,
          payload: removed,
          undo: async () => {
            if (isRollupRow) {
              // Server zeroed planned; restore planned amount on the same row.
              const undoData = await captainFetchJson<{
                entry?: BudgetEntryRow;
              }>(budgetEntriesUrl(`/api/budget/entries/${removed.id}`), {
                method: "PATCH",
                body: JSON.stringify({
                  planned: removed.planned,
                  notes: removed.notes,
                }),
              });
              if (undoData.entry) onUpdated(undoData.entry);
              return;
            }
            const undoData = await captainFetchJson<{ entry?: BudgetEntryRow }>(
              budgetEntriesUrl(),
              {
                method: "POST",
                body: JSON.stringify({
                  year: removed.year,
                  month: removed.month,
                  flow: removed.flow,
                  category: removed.category,
                  entryKind: removed.entryKind,
                  recurrence: removed.recurrence,
                  planned: removed.planned,
                  actual: removed.actual,
                  notes: removed.notes,
                }),
              },
            );
            if (undoData.entry) onCreated(undoData.entry);
          },
          redo: async () => {
            await captainFetchJson(
              budgetEntriesUrl(`/api/budget/entries/${removed.id}`),
              { method: "DELETE" },
            );
            if (isRollupRow) {
              onUpdated({
                ...removed,
                planned: 0,
                variance: removed.actual - 0,
              });
            } else {
              onDeleted(removed.id);
            }
          },
        });
        onOpenChange(false);
      } catch (error) {
        toastCaptainError(copy.toast.couldNotRemoveLine, error);
      }
    });
    setDeleteDialogOpen(false);
  }

  return { handleSubmit, handleDelete };
}

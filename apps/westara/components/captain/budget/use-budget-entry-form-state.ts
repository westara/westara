"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  type BudgetEntryFormSheetProps,
  type BudgetEntryFormValues,
  type BudgetEntryPrefill,
  emptyValues,
  valuesFromEntry,
} from "@/components/captain/budget/budget-entry-form-values";
import type { BudgetCopy } from "@/hooks/use-budget-copy";
import type { useBudgetCustomCategories } from "@/hooks/use-budget-custom-categories";
import type { useBudgetPlatformOverrides } from "@/hooks/use-budget-platform-overrides";
import { useFormatLocale } from "@/hooks/use-format-locale";
import {
  applyScopeHasMixedPlanned,
  BUDGET_APPLY_SCOPES,
  type BudgetApplyScope,
  lineRefFromValues,
  supportsBudgetApplyScope,
} from "@/lib/captain/budget/budget-apply-scope-shared";
import {
  type BudgetFlow,
  type BudgetRecurrence,
  usesRecurrenceSchedule,
} from "@/lib/captain/budget/budget-categories-shared";
import {
  BUDGET_CUSTOM_CATEGORY_HINT,
  budgetCategoryOptionsWithCustom,
} from "@/lib/captain/budget/budget-custom-categories-shared";
import {
  budgetEntryClassificationChanged,
  budgetEntryClassificationForForm,
  findForecastMonthEntryForForm,
  resolveApplyScopePersistClassification,
  resolveBudgetFormCategoryHint,
  shouldAssignDefaultForecastCategory,
} from "@/lib/captain/budget/budget-entry-form-shared";
import type { ForecastLineRef } from "@/lib/captain/budget/budget-forecast-cell-shared";
import { isBudgetTransactionRollupEntry } from "@/lib/captain/budget/budget-rollup-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";

export function useBudgetEntryFormState({
  mode,
  focus,
  defaultFlow,
  entry,
  defaultYear,
  defaultMonth,
  prefill,
  focusPlanned,
  forecastRows,
  newLineOnly,
  reclassifyLine,
  copy,
  customCategories,
  platformOverrides,
}: {
  mode: BudgetEntryFormSheetProps["mode"];
  focus: BudgetEntryFormSheetProps["focus"];
  defaultFlow: BudgetFlow;
  entry: BudgetEntryRow | null;
  defaultYear: number;
  defaultMonth: number;
  prefill: BudgetEntryPrefill | null;
  focusPlanned: boolean;
  forecastRows: BudgetEntryRow[];
  newLineOnly: boolean;
  reclassifyLine: ForecastLineRef | null;
  copy: BudgetCopy;
  customCategories: ReturnType<typeof useBudgetCustomCategories>["categories"];
  platformOverrides: ReturnType<typeof useBudgetPlatformOverrides>["overrides"];
}) {
  const plannedRef = useRef<HTMLInputElement>(null);
  const [values, setValues] = useState<BudgetEntryFormValues>(() =>
    mode === "edit" && entry
      ? valuesFromEntry(entry)
      : emptyValues(defaultYear, defaultMonth, focus, defaultFlow, prefill),
  );
  const isRollupRow = !!entry && isBudgetTransactionRollupEntry(entry);
  // Reclassify: bill type + schedule stay visible. Amount-edit / create: under
  // More options so the happy path is identity · amount · apply scope.
  const showInlineClassification =
    focus === "forecast" && !isRollupRow && !!reclassifyLine;
  const [saving, setSaving] = useState(false);
  /** Sync guard — `saving` state alone leaves a window before re-render. */
  const submittingRef = useRef(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  // Apply scope lives outside details. Open advanced only for notes or reclassify.
  const [showAdvanced, setShowAdvanced] = useState(() => {
    if (reclassifyLine) return true;
    if (entry?.notes?.trim()) return true;
    return false;
  });
  const [applyScope, setApplyScope] = useState<BudgetApplyScope>("month");
  const [isCustomCategory, setIsCustomCategory] = useState(false);
  const [customCategoryInput, setCustomCategoryInput] = useState("");

  const isReclassifying = !!reclassifyLine;
  const [reclassMode, setReclassMode] = useState<"migrate" | "this-only">(
    "migrate",
  );

  const baselineClassification = useMemo(() => {
    if (reclassifyLine) {
      return {
        entryKind: reclassifyLine.entryKind,
        recurrence: reclassifyLine.recurrence,
      };
    }
    if (entry) {
      return budgetEntryClassificationForForm(entry);
    }
    return {
      entryKind: values.entryKind,
      recurrence: values.recurrence,
    };
  }, [reclassifyLine, entry, values.entryKind, values.recurrence]);

  const classificationChanged = budgetEntryClassificationChanged(
    { entryKind: values.entryKind, recurrence: values.recurrence },
    baselineClassification,
  );

  const originalEntryKind = baselineClassification.entryKind;
  const originalRecurrence = baselineClassification.recurrence;

  // Prefer amount after open for plan create / cell focus on desktop.
  // Phones: no steal — keyboard covers apply-scope and Speichern.
  const preferAmountFocus =
    !isReclassifying &&
    (focusPlanned || (mode === "create" && focus === "forecast"));
  useEffect(() => {
    if (!preferAmountFocus) return;
    const timer = window.setTimeout(() => {
      if (window.matchMedia("(max-width: 767px)").matches) return;
      plannedRef.current?.focus();
      plannedRef.current?.select();
    }, 120);
    return () => window.clearTimeout(timer);
  }, [preferAmountFocus]);

  // Migration radios live under More options — re-open when kind/schedule changes
  // (even if classification was already "changed" and advanced was collapsed).
  // Render-time adjust (not an effect) so we avoid set-state-in-effect cascades.
  const advancedOpenKey = `${values.entryKind}|${values.recurrence}|${classificationChanged ? 1 : 0}|${focus}|${mode}|${isReclassifying ? 1 : 0}`;
  const [prevAdvancedOpenKey, setPrevAdvancedOpenKey] =
    useState(advancedOpenKey);
  if (advancedOpenKey !== prevAdvancedOpenKey) {
    setPrevAdvancedOpenKey(advancedOpenKey);
    if (
      classificationChanged &&
      focus === "forecast" &&
      (mode === "edit" || isReclassifying)
    ) {
      setShowAdvanced(true);
    }
  }

  // When opened for reclassify from line menu, pre-populate classification (adjust during render).
  const [prevReclassifyLine, setPrevReclassifyLine] = useState(reclassifyLine);
  if (reclassifyLine && reclassifyLine !== prevReclassifyLine) {
    setPrevReclassifyLine(reclassifyLine);
    setValues((prev) => ({
      ...prev,
      flow: reclassifyLine.flow,
      category: reclassifyLine.category,
      entryKind: reclassifyLine.entryKind,
      recurrence: (reclassifyLine.recurrence || "monthly") as BudgetRecurrence,
    }));
    setShowAdvanced(true);
    if (reclassMode !== "migrate") setReclassMode("migrate");
  } else if (!reclassifyLine && prevReclassifyLine) {
    setPrevReclassifyLine(null);
  }

  const baseOptions = useMemo(
    () =>
      budgetCategoryOptionsWithCustom(
        values.flow,
        customCategories,
        platformOverrides,
      ),
    [customCategories, platformOverrides, values.flow],
  );

  // All built-in + custom categories stay available — e.g. Insurance fixed and flexible
  // as separate plan lines in the same year (different entry kind / recurrence).
  const availableOptions = baseOptions;

  const selectedCategoryHint = useMemo(() => {
    const option = availableOptions.find(
      (row) => row.value === values.category,
    );
    return resolveBudgetFormCategoryHint({
      category: values.category,
      localizedHint: copy.categoryHint(values.category),
      catalogHint: option?.hint,
      customHintToken: BUDGET_CUSTOM_CATEGORY_HINT,
    });
  }, [availableOptions, copy, values.category]);

  const reorderCategoryBeforePlanned = focus === "forecast" && !isRollupRow;

  const usedCategoriesThisYear = useMemo(
    () =>
      new Set(
        (forecastRows || [])
          .filter(
            (r) =>
              r.year === (Number(values.year) || defaultYear) &&
              r.flow === values.flow &&
              !isBudgetTransactionRollupEntry(r),
          )
          .map((r) => r.category),
      ),
    [forecastRows, values.year, values.flow, defaultYear],
  );

  const isNewLineIntent =
    mode === "create" &&
    (newLineOnly || !usedCategoriesThisYear.has(values.category));

  // Spend create always needs a picker; forecast uses it for new plan lines only.
  const showCategoryPicker =
    mode === "create" && (focus === "spend" || isNewLineIntent);

  // Detect whether this category already has a plan line in the exact target month.
  // If creating another one, gently suggest descriptive names for separate actual tracking.
  const siblingLinesThisMonth = useMemo(() => {
    const y = Number(values.year) || defaultYear;
    const m = Number(values.month) || defaultMonth;
    return (forecastRows || []).filter(
      (r) =>
        r.year === y &&
        r.month === m &&
        r.category === values.category &&
        r.flow === values.flow &&
        !isBudgetTransactionRollupEntry(r),
    ).length;
  }, [
    forecastRows,
    values.year,
    values.month,
    values.category,
    values.flow,
    defaultYear,
    defaultMonth,
  ]);

  const showMultiLineSuggestion =
    mode === "create" &&
    !isRollupRow &&
    siblingLinesThisMonth > 0 &&
    focus === "forecast";

  const formatLocale = useFormatLocale();
  const monthOptions = useMemo(
    () =>
      Array.from({ length: 12 }, (_, i) => {
        const value = String(i + 1);
        const label = new Date(2000, i, 1).toLocaleString(formatLocale, {
          month: "short",
        });
        return { value, label };
      }),
    [formatLocale],
  );

  // Create forecast: default to a category not yet in the table (adjust during render).
  // Skip while naming a custom category — otherwise the first built-in overwrites it.
  if (
    mode === "create" &&
    focus === "forecast" &&
    !prefill?.category &&
    shouldAssignDefaultForecastCategory({
      isCustomCategory,
      category: values.category,
      availableValues: availableOptions.map((option) => option.value),
    })
  ) {
    const first = availableOptions[0];
    if (first && first.value !== values.category) {
      setValues((prev) => ({
        ...prev,
        category: first.value,
        entryKind: first.defaultKind ?? prev.entryKind,
        recurrence: first.defaultRecurrence,
      }));
    }
  }

  // Promote custom category input when value is not in base options (adjust during render).
  const categoryIsKnown = baseOptions.some((o) => o.value === values.category);
  if (!categoryIsKnown && values.category && !isCustomCategory) {
    setIsCustomCategory(true);
    setCustomCategoryInput(values.category);
  }

  const sheetTitle =
    mode === "edit"
      ? focus === "spend"
        ? copy.form.spendEditTitle
        : copy.form.forecastEdit
      : focus === "spend"
        ? copy.form.spendCreateTitle
        : isNewLineIntent
          ? values.flow === "income"
            ? copy.form.forecastCreateIncome
            : copy.form.forecastCreateExpense
          : values.flow === "income"
            ? copy.form.forecastAddToLineIncome
            : copy.form.forecastAddToLineExpense;

  const periodLabelFor = (year: number, month: number) =>
    copy.forecastCell.periodLabel(year, month);

  const periodSubtitle = periodLabelFor(
    Number(values.year) || defaultYear,
    Number(values.month) || defaultMonth,
  );
  const sheetSubtitle =
    focus === "forecast" && mode === "edit"
      ? `${copy.categoryLabel(values.category)} · ${periodSubtitle}`
      : focus === "spend" || mode === "edit"
        ? periodSubtitle
        : isNewLineIntent
          ? copy.form.forecastSubtitleNewLine(defaultYear)
          : copy.form.forecastSubtitleMonthValue(defaultYear);

  const hideLockedForecastIdentity =
    mode === "edit" && focus === "forecast" && !isReclassifying;

  const plannedLabel =
    focus === "spend"
      ? copy.form.planned
      : values.flow === "income"
        ? copy.form.expected
        : copy.form.planned;
  /** Currency via € suffix + aria — keep label short. */
  const plannedAria =
    focus === "spend"
      ? copy.form.plannedAria
      : values.flow === "income"
        ? copy.form.expectedAria
        : copy.form.plannedAria;

  const actualLabel =
    values.flow === "income" ? copy.form.received : copy.form.spent;
  const actualAria =
    values.flow === "income" ? copy.form.receivedAria : copy.form.spentAria;

  const anchorYear = Number(values.year) || defaultYear;
  const anchorMonth = Number(values.month) || defaultMonth;
  const lineRecurrence = usesRecurrenceSchedule(
    values.entryKind,
    values.recurrence,
  )
    ? values.recurrence || "monthly"
    : null;
  const showApplyScope =
    focus === "forecast" &&
    supportsBudgetApplyScope(values.entryKind, lineRecurrence);
  const scopeOptions = BUDGET_APPLY_SCOPES.filter(
    (scope) => scope !== "rest_of_year" || anchorMonth < 12,
  );
  const lineRef = lineRefFromValues({
    flow: values.flow,
    category: values.category,
    entryKind: values.entryKind,
    recurrence: lineRecurrence,
  });
  const mixedPlannedInScope =
    showApplyScope &&
    applyScope !== "month" &&
    applyScopeHasMixedPlanned(
      forecastRows,
      lineRef,
      anchorYear,
      applyScope,
      anchorMonth,
    );

  const isFullYearApply = applyScope === "full_year";

  const persistClassification = resolveApplyScopePersistClassification({
    entry,
    formEntryKind: values.entryKind,
    formRecurrence: usesRecurrenceSchedule(values.entryKind, values.recurrence)
      ? values.recurrence
      : null,
  });

  // For create in forecast (e.g. FAB), detect if the exact month entry for this line already exists.
  // If so, we will PATCH instead of POST to avoid "duplicate line" error.
  // This allows editing/setting a month value on an existing category line.
  // Must NOT map fixed plan lines onto variable auto-rollup twins (Kapitalerträge).
  const existingEntryForCurrentSelection = useMemo(() => {
    if (mode !== "create" || focus !== "forecast") return null;
    const y = Number(values.year) || defaultYear;
    const m = Number(values.month) || defaultMonth;
    const rec = usesRecurrenceSchedule(values.entryKind, values.recurrence)
      ? values.recurrence || "monthly"
      : null;
    return findForecastMonthEntryForForm(forecastRows || [], {
      year: y,
      month: m,
      category: values.category,
      flow: values.flow,
      entryKind: values.entryKind,
      recurrence: rec,
      lineEntryKind: prefill?.entryKind ?? values.entryKind,
    });
  }, [
    mode,
    focus,
    values,
    forecastRows,
    defaultYear,
    defaultMonth,
    prefill?.entryKind,
  ]);

  return {
    plannedRef,
    values,
    setValues,
    isRollupRow,
    showInlineClassification,
    saving,
    setSaving,
    submittingRef,
    deleteDialogOpen,
    setDeleteDialogOpen,
    showAdvanced,
    setShowAdvanced,
    applyScope,
    setApplyScope,
    isCustomCategory,
    setIsCustomCategory,
    customCategoryInput,
    setCustomCategoryInput,
    isReclassifying,
    reclassMode,
    setReclassMode,
    classificationChanged,
    originalEntryKind,
    originalRecurrence,
    availableOptions,
    selectedCategoryHint,
    reorderCategoryBeforePlanned,
    showCategoryPicker,
    showMultiLineSuggestion,
    monthOptions,
    sheetTitle,
    periodLabelFor,
    sheetSubtitle,
    hideLockedForecastIdentity,
    plannedLabel,
    plannedAria,
    actualLabel,
    actualAria,
    anchorYear,
    anchorMonth,
    showApplyScope,
    scopeOptions,
    mixedPlannedInScope,
    isFullYearApply,
    persistClassification,
    existingEntryForCurrentSelection,
  };
}

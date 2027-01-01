"use client";

import { Pencil, RefreshCw } from "lucide-react";
import { useId } from "react";
import { BudgetCategorySelect } from "@/components/captain/budget/budget-category-select";
import { BudgetCategoryTile } from "@/components/captain/budget/budget-category-tile";
import { BudgetEntryClassificationFields } from "@/components/captain/budget/budget-entry-classification-fields";
import { BudgetEntryFormAdvanced } from "@/components/captain/budget/budget-entry-form-advanced";
import type { BudgetEntryFormSheetProps } from "@/components/captain/budget/budget-entry-form-values";
import { BudgetFlowSwitch } from "@/components/captain/budget/budget-flow-switch";
import {
  BudgetSheetFooter,
  BudgetSheetFooterSplit,
  BudgetSheetHeader,
} from "@/components/captain/budget/budget-sheet-shell";
import { useBudgetEntryFormSave } from "@/components/captain/budget/use-budget-entry-form-save";
import { useBudgetEntryFormState } from "@/components/captain/budget/use-budget-entry-form-state";
import { CaptainConfirmDialog } from "@/components/captain/captain-confirm-dialog";
import { CaptainDeleteButton } from "@/components/captain/captain-delete-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useBudgetAutopilotCopy } from "@/hooks/use-budget-autopilot-copy";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useBudgetCustomCategories } from "@/hooks/use-budget-custom-categories";
import { useBudgetPlatformOverrides } from "@/hooks/use-budget-platform-overrides";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useUndoStack } from "@/hooks/use-undo-stack";
import {
  type BudgetFlow,
  budgetCategoryOptionsForFlow,
  defaultKindForCategory,
  defaultRecurrenceForCategory,
} from "@/lib/captain/budget/budget-categories-shared";
import {
  BUDGET_ACTUALS_CATEGORY_ICON_STYLE,
  BUDGET_PLAN_CATEGORY_ICON_STYLE,
} from "@/lib/captain/budget/budget-category-icons-shared";
import { parseBudgetMoneyInput } from "@/lib/captain/budget/budget-money-input-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { cn } from "@/lib/utils";

export type {
  BudgetEntryFormSheetProps,
  BudgetFormFocus,
} from "@/components/captain/budget/budget-entry-form-values";

export function BudgetEntryFormContent({
  mode,
  focus,
  defaultFlow = "expense",
  entry,
  defaultYear,
  defaultMonth,
  prefill = null,
  focusPlanned = false,
  forecastRows = [],
  newLineOnly = false,
  reclassifyLine = null,
  onOpenChange,
  onCreated,
  onUpdated,
  onBulkApplied,
  onDeleted,
  onReclassified,
}: Omit<BudgetEntryFormSheetProps, "open">) {
  const copy = useBudgetCopy();
  const autopilotCopy = useBudgetAutopilotCopy();
  const categoryIconStyle =
    focus === "spend"
      ? BUDGET_ACTUALS_CATEGORY_ICON_STYLE
      : BUDGET_PLAN_CATEGORY_ICON_STYLE;
  const { toastCaptainError } = useCaptainErrorToast();
  const { categories: customCategories, persistNewCategories } =
    useBudgetCustomCategories();
  const { overrides: platformOverrides } = useBudgetPlatformOverrides();
  const parseAmount = (raw: string, field: string): number | null => {
    const trimmed = raw.trim();
    if (!trimmed) return 0;
    const n = parseBudgetMoneyInput(trimmed);
    if (n == null || n < 0) {
      toast.error(copy.toast.invalidAmount(field));
      return null;
    }
    return n;
  };
  const formId = useId();
  const { push } = useUndoStack();
  const {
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
    actualAria,
    anchorYear,
    anchorMonth,
    showApplyScope,
    scopeOptions,
    mixedPlannedInScope,
    isFullYearApply,
    persistClassification,
    existingEntryForCurrentSelection,
  } = useBudgetEntryFormState({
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
  });

  const { handleSubmit, handleDelete } = useBudgetEntryFormSave({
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
  });

  function setFlow(flow: BudgetFlow) {
    const first = budgetCategoryOptionsForFlow(flow)[0];
    setValues((prev) => ({
      ...prev,
      flow,
      category:
        first?.value ?? (flow === "income" ? "Salary — Full-time" : "Rent"),
      entryKind: first?.defaultKind ?? "variable",
      recurrence: first?.defaultRecurrence ?? "monthly",
    }));
  }

  const classificationFields = (
    <BudgetEntryClassificationFields
      formId={formId}
      flow={values.flow}
      entryKind={values.entryKind}
      recurrence={values.recurrence}
      onEntryKindChange={(entryKind) =>
        setValues((prev) => ({
          ...prev,
          entryKind,
          recurrence:
            entryKind === "fixed"
              ? defaultRecurrenceForCategory(
                  prev.category,
                  prev.flow,
                  customCategories,
                  platformOverrides,
                )
              : prev.recurrence,
        }))
      }
      onRecurrenceChange={(recurrence) =>
        setValues((prev) => ({ ...prev, recurrence }))
      }
      copy={copy}
      disabled={isRollupRow}
    />
  );

  // One meta line only — category hint wins; avoid stacking defaults whisper.
  const categoryMetaLine = selectedCategoryHint
    ? selectedCategoryHint
    : !showInlineClassification &&
        focus === "forecast" &&
        !isRollupRow &&
        showCategoryPicker
      ? copy.categoryDefaultsHint(
          values.entryKind,
          values.recurrence,
          values.flow,
        )
      : null;

  const formLabelClass =
    "budget-form-label text-xs font-medium tracking-normal normal-case";

  const categoryFields = (
    <>
      {showCategoryPicker ? (
        <div className="budget-form-field">
          <Label htmlFor={`${formId}-category`} className={formLabelClass}>
            {copy.form.category}
          </Label>
          <BudgetCategorySelect
            id={`${formId}-category`}
            ariaLabel={copy.form.categoryAria}
            className="budget-form-select captain-touch h-11 w-full"
            required
            iconStyle={categoryIconStyle}
            flow={values.flow}
            value={isCustomCategory ? "__custom__" : values.category}
            triggerLabel={
              isCustomCategory ? copy.form.createCustomCategory : undefined
            }
            options={availableOptions}
            trailingOptions={[
              {
                value: "__custom__",
                label: copy.form.createCustomCategory,
              },
            ]}
            copy={copy}
            onValueChange={(val) => {
              if (val === "__custom__") {
                setIsCustomCategory(true);
                setCustomCategoryInput("");
                setValues((prev) => ({
                  ...prev,
                  category: "",
                  entryKind: "variable",
                  recurrence: "monthly",
                }));
                return;
              }
              setIsCustomCategory(false);
              setCustomCategoryInput("");
              setValues((prev) => ({
                ...prev,
                category: val,
                entryKind:
                  defaultKindForCategory(
                    val,
                    prev.flow,
                    customCategories,
                    platformOverrides,
                  ) ?? prev.entryKind,
                recurrence:
                  defaultRecurrenceForCategory(
                    val,
                    prev.flow,
                    customCategories,
                    platformOverrides,
                  ) ?? prev.recurrence,
              }));
            }}
          />
          {categoryMetaLine ? (
            <p className="budget-form-field__meta">{categoryMetaLine}</p>
          ) : null}
        </div>
      ) : (mode === "create" || mode === "edit") &&
        !hideLockedForecastIdentity ? (
        <div className="budget-form-field">
          <Label className={formLabelClass}>{copy.form.category}</Label>
          <div className="flex h-11 items-center gap-2 rounded-md border bg-muted/30 px-3 text-sm font-medium">
            <BudgetCategoryTile category={values.category} flow={values.flow} />
            <span>{copy.categoryLabel(values.category)}</span>
          </div>
          <p className="budget-form-field__meta">
            {mode === "edit"
              ? copy.form.existingLineEditHint
              : copy.form.existingLineCreateHint}
          </p>
        </div>
      ) : null}

      {showInlineClassification ? classificationFields : null}

      {isCustomCategory ? (
        <div className="budget-form-field">
          <Label className={formLabelClass}>
            {copy.form.customCategoryName}
          </Label>
          <Input
            className="budget-form-input h-11 py-0"
            value={customCategoryInput}
            onChange={(e) => {
              const val = e.target.value;
              setCustomCategoryInput(val);
              setValues((prev) => ({
                ...prev,
                category: val.trim(),
              }));
            }}
            placeholder={copy.form.customCategoryPlaceholder}
          />
          <p className="budget-form-field__meta">
            {copy.form.customCategoryHint}
          </p>
        </div>
      ) : null}
    </>
  );

  const currencySymbol = copy.form.amountCurrencySymbol || "€";
  const heroFieldId =
    focus === "spend" ? `${formId}-actual` : `${formId}-planned`;
  const heroName = focus === "spend" ? "actual" : "planned";
  const heroAria = focus === "spend" ? actualAria : plannedAria;
  const heroValue = focus === "spend" ? values.actual : values.planned;

  return (
    <>
      <BudgetSheetHeader title={sheetTitle} subtitle={sheetSubtitle} />

      <form
        id={formId}
        className="budget-sheet-form budget-form-body flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-y-contain px-4 py-4 md:px-6 md:py-5"
        onSubmit={handleSubmit}
      >
        <div className="budget-form-stack space-y-4">
          {/* North Star Hero Amount + centered flow switch */}
          <div className="flex flex-col items-center gap-3 pt-1 pb-2">
            <label
              htmlFor={heroFieldId}
              className="inline-flex cursor-text items-baseline justify-center gap-1.5 border-b border-transparent pb-0.5 transition-colors focus-within:border-[var(--captain-gold)]/55"
            >
              <input
                ref={focus === "spend" ? undefined : plannedRef}
                id={heroFieldId}
                name={heroName}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                aria-label={heroAria}
                value={heroValue}
                required={focus === "spend"}
                disabled={focus === "spend" ? false : isReclassifying}
                placeholder="0"
                onChange={(event) => {
                  const next = event.target.value;
                  setValues((prev) =>
                    focus === "spend"
                      ? { ...prev, actual: next }
                      : { ...prev, planned: next },
                  );
                }}
                className="w-44 bg-transparent text-center font-mono text-3xl font-semibold tracking-tight text-foreground placeholder:text-placeholder outline-none disabled:opacity-50 sm:text-4xl"
              />
              <span
                aria-hidden
                className="font-mono text-xl font-medium text-muted-foreground/70 sm:text-2xl"
              >
                {currencySymbol}
              </span>
            </label>

            {hideLockedForecastIdentity ? null : (
              <div className="flex justify-center [&>div]:min-h-0 [&>div]:justify-center">
                <BudgetFlowSwitch
                  label={autopilotCopy.form.typeLabel}
                  labelClassName="sr-only"
                  value={values.flow}
                  onChange={setFlow}
                  readOnly={mode === "edit"}
                />
              </div>
            )}

            {isReclassifying ? (
              <p className="budget-form-field__meta text-center">
                {copy.form.reclassCarryNote}
              </p>
            ) : null}
          </div>

          {focus === "spend" ? (
            <div className="flex items-start gap-2 px-1 captain-type-meta leading-snug text-muted-foreground md:px-0">
              {isRollupRow ? (
                <RefreshCw
                  className="mt-0.5 size-3.5 shrink-0 text-muted-foreground/70"
                  aria-hidden
                />
              ) : (
                <Pencil
                  className="mt-0.5 size-3.5 shrink-0 text-muted-foreground/70"
                  aria-hidden
                />
              )}
              <span>
                {isRollupRow
                  ? copy.form.actualAutoNote
                  : copy.form.actualManualNote}
              </span>
            </div>
          ) : null}

          <div className="divide-y divide-border/50 overflow-hidden rounded-2xl border border-border/70 bg-card/70 md:rounded-none md:border-x-0 md:border-t md:border-b-0 md:bg-transparent">
            {reorderCategoryBeforePlanned && !hideLockedForecastIdentity ? (
              <div className="space-y-3 px-4 py-3 md:px-0">
                {categoryFields}
              </div>
            ) : null}

            {focus === "spend" ? (
              <div className="flex min-h-12 items-center justify-between gap-3 px-4 py-2 md:px-0">
                <Label
                  htmlFor={`${formId}-planned`}
                  className="shrink-0 text-xs font-medium text-muted-foreground"
                >
                  {plannedLabel}
                </Label>
                <div className="flex w-36 items-center gap-1 rounded-lg border border-border/60 bg-background/70 px-2.5 focus-within:border-[var(--captain-gold)]/60">
                  <input
                    ref={plannedRef}
                    id={`${formId}-planned`}
                    name="planned"
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    aria-label={plannedAria}
                    value={values.planned}
                    disabled={isReclassifying}
                    placeholder="0"
                    onChange={(event) =>
                      setValues((prev) => ({
                        ...prev,
                        planned: event.target.value,
                      }))
                    }
                    className="h-9 w-full bg-transparent text-right font-mono text-sm text-foreground placeholder:text-placeholder outline-none disabled:opacity-50"
                  />
                  <span
                    aria-hidden
                    className="font-mono text-xs text-muted-foreground"
                  >
                    {currencySymbol}
                  </span>
                </div>
              </div>
            ) : null}

            {!reorderCategoryBeforePlanned ? (
              <div className="space-y-3 px-4 py-3 md:px-0">
                {categoryFields}
              </div>
            ) : null}

            {showApplyScope ? (
              <div className="space-y-2 px-4 py-3 md:px-0">
                <div
                  id={`${formId}-apply-legend`}
                  className="text-xs font-medium text-muted-foreground"
                >
                  {copy.form.applyScopeLegend}
                </div>
                <div
                  role="radiogroup"
                  aria-labelledby={`${formId}-apply-legend`}
                  className="grid gap-1 rounded-xl bg-muted/45 p-1"
                  style={{
                    gridTemplateColumns: `repeat(${scopeOptions.length}, minmax(0, 1fr))`,
                  }}
                >
                  {scopeOptions.map((scope) => {
                    const checked = applyScope === scope;
                    return (
                      <label
                        key={scope}
                        className={cn(
                          "captain-touch flex cursor-pointer items-center justify-center rounded-lg px-2 py-2 text-center text-xs leading-tight font-medium transition-colors",
                          checked
                            ? "bg-card text-foreground shadow-xs"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        <input
                          type="radio"
                          name={`${formId}-apply-scope`}
                          checked={checked}
                          onChange={() => setApplyScope(scope)}
                          className="sr-only"
                        />
                        <span className="text-pretty">
                          {copy.form.applyScopeOptionLabel(
                            scope,
                            anchorMonth,
                            anchorYear,
                          )}
                        </span>
                      </label>
                    );
                  })}
                </div>
                {mixedPlannedInScope ? (
                  <p className="budget-form-field__meta">
                    {copy.form.applyScopeMixedHint}
                  </p>
                ) : null}
                {showMultiLineSuggestion && copy.form.pooledCategoryNote ? (
                  <p className="budget-form-field__meta">
                    {copy.form.pooledCategoryNote}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>

          {!showApplyScope &&
          showMultiLineSuggestion &&
          copy.form.pooledCategoryNote ? (
            <p className="budget-form-note">{copy.form.pooledCategoryNote}</p>
          ) : null}

          <BudgetEntryFormAdvanced
            showAdvanced={showAdvanced}
            setShowAdvanced={setShowAdvanced}
            copy={copy}
            showInlineClassification={showInlineClassification}
            isRollupRow={isRollupRow}
            classificationFields={classificationFields}
            isReclassifying={isReclassifying}
            classificationChanged={classificationChanged}
            focus={focus}
            formId={formId}
            reclassMode={reclassMode}
            setReclassMode={setReclassMode}
            mode={mode}
            formLabelClass={formLabelClass}
            isFullYearApply={isFullYearApply}
            values={values}
            setValues={setValues}
            monthOptions={monthOptions}
          />
        </div>
      </form>

      <BudgetSheetFooter>
        {mode === "edit" && entry ? (
          <CaptainDeleteButton onClick={() => setDeleteDialogOpen(true)}>
            {focus === "forecast"
              ? copy.form.clearMonthPlan
              : copy.form.deleteLine}
          </CaptainDeleteButton>
        ) : null}
        <BudgetSheetFooterSplit
          cancelLabel={copy.form.cancel}
          onCancel={() => onOpenChange(false)}
          submitLabel={
            focus === "spend" ? copy.form.saveSpend : copy.form.saveForecast
          }
          savingLabel={copy.form.saving}
          saving={saving}
          formId={formId}
        />
      </BudgetSheetFooter>

      <CaptainConfirmDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        title={
          focus === "forecast" && entry
            ? copy.deleteMonth.title(
                periodLabelFor(
                  Number(values.year) || defaultYear,
                  Number(values.month) || defaultMonth,
                ),
              )
            : copy.delete.title
        }
        description={
          focus === "forecast" && entry
            ? copy.deleteMonth.description(
                copy.categoryDisplayLabel(values.category),
                periodLabelFor(
                  Number(values.year) || defaultYear,
                  Number(values.month) || defaultMonth,
                ),
              )
            : copy.delete.description
        }
        confirmLabel={
          focus === "forecast" ? copy.deleteMonth.confirm : copy.delete.confirm
        }
        variant="destructive"
        loading={saving}
        onConfirm={() => void handleDelete()}
      />
    </>
  );
}

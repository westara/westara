"use client";

import { ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useState } from "react";
import { BudgetFlowSwitch } from "@/components/captain/budget/budget-flow-switch";
import {
  type BudgetRuleDuplicateAction,
  BudgetRuleDuplicateDialog,
} from "@/components/captain/budget/budget-rule-duplicate-dialog";
import { BudgetRuleFormPreview } from "@/components/captain/budget/budget-rule-form-preview";
import {
  BudgetSheet,
  BudgetSheetFooter,
  BudgetSheetFooterSplit,
  BudgetSheetHeader,
} from "@/components/captain/budget/budget-sheet-shell";
import { BudgetWritableCategoryField } from "@/components/captain/budget/budget-writable-category-field";
import { LoanObligationLinks } from "@/components/captain/contracts/loan-obligation-links";
import { MoneyAmountField } from "@/components/captain/money-amount-field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useBudgetAutopilotCopy } from "@/hooks/use-budget-autopilot-copy";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useBudgetCustomCategories } from "@/hooks/use-budget-custom-categories";
import { useBudgetPlatformOverrides } from "@/hooks/use-budget-platform-overrides";
import { useIsMobile } from "@/hooks/use-mobile";
import { getCashOverviewClient } from "@/lib/captain/budget/budget-cash-wallet-client-shared";
import { isCashWithdrawalRuleNeedle } from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import {
  type BudgetFlow,
  isBudgetAccountTransferCategory,
} from "@/lib/captain/budget/budget-categories-shared";
import { BUDGET_ACTUALS_CATEGORY_ICON_STYLE } from "@/lib/captain/budget/budget-category-icons-shared";
import { budgetCategoryOptionsWithCustom } from "@/lib/captain/budget/budget-custom-categories-shared";
import {
  BUDGET_MONEY_INPUT_FORMAT,
  formatBudgetMoneyInput,
  parseBudgetMoneyInput,
} from "@/lib/captain/budget/budget-money-input-shared";
import {
  budgetRuleFormSaveKey,
  buildBudgetRuleFormDefaults,
} from "@/lib/captain/budget/budget-rule-form-defaults-shared";
import type { BudgetRuleApplyChange } from "@/lib/captain/budget/budget-rules-apply-plan-shared";
import {
  applyBudgetRuleToPastClient,
  budgetRuleDuplicateFromUnknown,
  createBudgetRuleClient,
  patchBudgetRuleClient,
  testBudgetRuleClient,
} from "@/lib/captain/budget/budget-rules-client-shared";
import { budgetRuleFormMountKey } from "@/lib/captain/budget/budget-rules-preview-shared";
import {
  BUDGET_RULE_DISPLAY_PAYEE_MAX,
  type BudgetRuleAmountMode,
  type BudgetRuleRow,
  type BudgetRuleTestTransaction,
  budgetRuleAmountBounds,
  budgetRuleDisplayPayeePreview,
  budgetRulesPageHref,
  normalizeBudgetRuleDisplayPayee,
  normalizePayeeNeedle,
} from "@/lib/captain/budget/budget-rules-shared";
import {
  resolvedRuleLinkedContractId,
  ruleShowsLoanObligation,
} from "@/lib/captain/contracts/loan-obligation-links-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

export type BudgetRuleFormSavedMeta = {
  appliedCount: number;
  changes: BudgetRuleApplyChange[];
};

import type {
  BudgetRuleFormBodyProps,
  BudgetRuleFormSheetProps,
} from "@/components/captain/budget/budget-rule-form-types";

function BudgetRuleFormBody({
  mode,
  rule,
  defaults,
  scratch,
  initialLinkedContractId,
  showApplyPast,
  suppressSuccessToast,
  createSource,
  onOpenChange,
  onSaved,
}: BudgetRuleFormBodyProps) {
  const formId = useId();
  const payeeFieldId = `${formId}-payee`;
  const router = useRouter();
  const budgetCopy = useBudgetCopy();
  const isMobile = useIsMobile();
  const autopilotCopy = useBudgetAutopilotCopy();
  const [duplicateRuleId, setDuplicateRuleId] = useState<string | null>(null);
  const [duplicateBusy, setDuplicateBusy] = useState(false);
  const [flow, setFlow] = useState<BudgetFlow>(defaults.flow);
  const [payeeContains, setPayeeContains] = useState(defaults.payeeContains);
  const [payeeFocused, setPayeeFocused] = useState(false);
  const [category, setCategory] = useState(defaults.category);
  const [linkedContractId, setLinkedContractId] = useState<string | null>(
    () => rule?.linkedContractId ?? initialLinkedContractId ?? null,
  );
  const [displayPayee, setDisplayPayee] = useState(defaults.displayPayee);
  // "More options": open when the draft already uses one of them.
  const [moreOpen, setMoreOpen] = useState(
    () =>
      defaults.displayPayee.trim().length > 0 || defaults.amountMode !== "any",
  );
  const [amountMode, setAmountMode] = useState<BudgetRuleAmountMode>(
    defaults.amountMode,
  );
  const [amountMin, setAmountMin] = useState(
    defaults.amountMin != null
      ? formatBudgetMoneyInput(defaults.amountMin)
      : "",
  );
  const [amountMax, setAmountMax] = useState(
    defaults.amountMax != null
      ? formatBudgetMoneyInput(defaults.amountMax)
      : "",
  );
  const [exactAmount, setExactAmount] = useState(
    defaults.exactAmount != null
      ? formatBudgetMoneyInput(defaults.exactAmount)
      : "",
  );
  const [applyPast, setApplyPast] = useState(false);
  const [saving, setSaving] = useState(false);
  const [payeeAutofillLock, setPayeeAutofillLock] = useState(scratch);
  const saveKey = budgetRuleFormSaveKey({
    payeeContains,
    flow,
    category,
    displayPayee,
    linkedContractId,
    amountMode,
    amountMin,
    amountMax,
    exactAmount,
  });
  // The key the sheet opened with. Edit saves only once something differs.
  const [openedSaveKey] = useState(saveKey);
  const nothingToSave = mode === "edit" && saveKey === openedSaveKey;
  const [matchPreview, setMatchPreview] = useState<{
    total: number;
    samples: BudgetRuleTestTransaction[];
    loading: boolean;
  }>({ total: 0, samples: [], loading: false });
  const [tinName, setTinName] = useState<string | null>(null);
  const payeeToken = normalizePayeeNeedle(payeeContains);
  const atmNeedle = isCashWithdrawalRuleNeedle(payeeToken);

  // Keep toggle honest: off when there is nothing to retro-apply (render adjust).
  if (
    (atmNeedle || (matchPreview.total === 0 && !matchPreview.loading)) &&
    applyPast
  ) {
    setApplyPast(false);
  }

  useEffect(() => {
    if (!atmNeedle || tinName !== null) return;
    let cancelled = false;
    void getCashOverviewClient()
      .then((overview) => {
        if (cancelled) return;
        const tin = overview.wallets.find(
          (wallet) => wallet.isPortemonnaie === true,
        );
        setTinName(tin?.name.trim() || "");
      })
      .catch(() => {
        if (!cancelled) setTinName("");
      });
    return () => {
      cancelled = true;
    };
  }, [atmNeedle, tinName]);

  const { categories: customCategories, persistNewCategories } =
    useBudgetCustomCategories();
  const { overrides: platformOverrides } = useBudgetPlatformOverrides();

  const categories = useMemo(
    () =>
      budgetCategoryOptionsWithCustom(
        flow,
        customCategories,
        platformOverrides,
      ),
    [customCategories, flow, platformOverrides],
  );

  const amountModeOptions = useMemo(
    () => [
      {
        value: "any" as const,
        label: autopilotCopy.form.amountModeAny,
      },
      {
        value: "exact" as const,
        label: autopilotCopy.form.amountModeExact,
      },
      {
        value: "range" as const,
        label: autopilotCopy.form.amountModeRange,
      },
    ],
    [
      autopilotCopy.form.amountModeAny,
      autopilotCopy.form.amountModeExact,
      autopilotCopy.form.amountModeRange,
    ],
  );

  // Live match preview — create, edit, and Anzeige-als before/after.
  // State updates only inside the debounced async callback (lint-safe).
  useEffect(() => {
    const token = normalizePayeeNeedle(payeeContains);

    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (token.length < 2) {
        if (!cancelled) {
          setMatchPreview({ total: 0, samples: [], loading: false });
        }
        return;
      }

      if (!cancelled) {
        setMatchPreview((prev) => ({ ...prev, loading: true }));
      }

      void (async () => {
        try {
          const minParsed =
            amountMode === "range" && amountMin.trim()
              ? parseBudgetMoneyInput(amountMin)
              : null;
          const maxParsed =
            amountMode === "range" && amountMax.trim()
              ? parseBudgetMoneyInput(amountMax)
              : null;
          const exactParsed =
            amountMode === "exact" && exactAmount.trim()
              ? parseBudgetMoneyInput(exactAmount)
              : null;
          const bounds = budgetRuleAmountBounds(amountMode, {
            exactAmount: exactParsed,
            amountMin: minParsed,
            amountMax: maxParsed,
          });
          const result = await testBudgetRuleClient({
            payeeContains: token,
            amountMin: bounds.amountMin,
            amountMax: bounds.amountMax,
            category,
            flow,
            limit: 5,
          });
          if (cancelled) return;
          setMatchPreview({
            total: result.totalMatched ?? result.matches.length,
            samples: result.matches.slice(0, 5),
            loading: false,
          });
        } catch {
          if (cancelled) return;
          setMatchPreview({ total: 0, samples: [], loading: false });
        }
      })();
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    amountMax,
    amountMin,
    amountMode,
    category,
    exactAmount,
    flow,
    payeeContains,
  ]);

  function handleFlowChange(nextFlow: BudgetFlow) {
    setFlow(nextFlow);
    const nextCategories = budgetCategoryOptionsWithCustom(
      nextFlow,
      customCategories,
      platformOverrides,
    );
    if (!nextCategories.some((option) => option.value === category)) {
      setCategory(nextCategories[0]?.value ?? category);
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    // Enter in a field submits too; an unchanged edit has nothing to send.
    if (nothingToSave) return;
    const token = normalizePayeeNeedle(payeeContains);
    if (token.length < 2) {
      toast.error(autopilotCopy.toast.payeeMinLength);
      return;
    }

    let min: number | null = null;
    let max: number | null = null;
    if (amountMode === "exact") {
      const exact = exactAmount.trim()
        ? parseBudgetMoneyInput(exactAmount)
        : null;
      if (exact == null || exact <= 0) {
        toast.error(autopilotCopy.toast.amountExactRequired);
        return;
      }
      min = exact;
      max = exact;
    } else if (amountMode === "range") {
      min = amountMin.trim() ? parseBudgetMoneyInput(amountMin) : null;
      max = amountMax.trim() ? parseBudgetMoneyInput(amountMax) : null;
      if (amountMin.trim() && min == null) {
        toast.error(autopilotCopy.toast.amountRangeRequired);
        return;
      }
      if (amountMax.trim() && max == null) {
        toast.error(autopilotCopy.toast.amountRangeRequired);
        return;
      }
      if (min == null && max == null) {
        toast.error(autopilotCopy.toast.amountRangeRequired);
        return;
      }
      if (min != null && max != null && min > max) {
        toast.error(autopilotCopy.toast.amountMinMax);
        return;
      }
    }

    await withBusy(setSaving, async () => {
      try {
        await persistNewCategories([{ label: category, flow }]);
        const payload = {
          payeeContains: token,
          category,
          flow,
          amountMin: min,
          amountMax: max,
          displayPayee: normalizeBudgetRuleDisplayPayee(displayPayee),
          linkedContractId: resolvedRuleLinkedContractId({
            category,
            linkedContractId,
          }),
        };

        let row: BudgetRuleRow;
        let duplicates: BudgetRuleRow[];

        if (mode === "edit" && rule) {
          const result = await patchBudgetRuleClient(rule.id, payload);
          row = result.row;
          duplicates = result.duplicates;
        } else {
          const result = await createBudgetRuleClient({
            ...payload,
            ...(createSource ? { source: createSource } : {}),
          });
          row = result.row;
          duplicates = result.duplicates;
        }

        let meta: BudgetRuleFormSavedMeta | undefined;
        if (mode === "create" && showApplyPast && applyPast) {
          try {
            const applied = await applyBudgetRuleToPastClient(row.id);
            meta = {
              appliedCount: applied.updated,
              changes: applied.changes,
            };
          } catch {
            toast.error(autopilotCopy.toast.applyFailed);
            meta = { appliedCount: 0, changes: [] };
          }
        }

        onSaved(row, meta);
        const duplicateWarning = autopilotCopy.duplicateWarning(duplicates);
        if (duplicateWarning && !suppressSuccessToast) {
          toast.message(duplicateWarning);
        } else if (!suppressSuccessToast) {
          // Parent may register undo when retro-apply produced changes — skip dual toast.
          const hasApplyUndo = Boolean(meta && meta.changes.length > 0);
          if (!hasApplyUndo) {
            if (meta && meta.appliedCount > 0) {
              toast.success(
                meta.appliedCount === 1
                  ? autopilotCopy.toast.appliedOne
                  : autopilotCopy.toast.appliedMany(meta.appliedCount),
              );
            } else {
              toast.success(
                mode === "edit"
                  ? autopilotCopy.toast.updated
                  : autopilotCopy.toast.saved,
              );
            }
          }
        }
        onOpenChange(false);
      } catch (err) {
        const duplicate = budgetRuleDuplicateFromUnknown(err);
        if (duplicate) {
          setDuplicateRuleId(duplicate.existingRuleId);
          return;
        }
        toast.error(autopilotCopy.toast.saveFailed);
      }
    });
  }

  async function handleDuplicateAction(action: BudgetRuleDuplicateAction) {
    const existingId = duplicateRuleId;
    if (!existingId) return;
    if (action === "cancel") {
      setDuplicateRuleId(null);
      return;
    }
    if (action === "open") {
      setDuplicateRuleId(null);
      onOpenChange(false);
      router.push(budgetRulesPageHref(existingId, { focus: true, edit: true }));
      return;
    }
    await withBusy(setDuplicateBusy, async () => {
      try {
        const token = normalizePayeeNeedle(payeeContains);
        let min: number | null = null;
        let max: number | null = null;
        if (amountMode === "exact") {
          const exact = exactAmount.trim()
            ? parseBudgetMoneyInput(exactAmount)
            : null;
          min = exact;
          max = exact;
        } else if (amountMode === "range") {
          min = amountMin.trim() ? parseBudgetMoneyInput(amountMin) : null;
          max = amountMax.trim() ? parseBudgetMoneyInput(amountMax) : null;
        }
        const result = await createBudgetRuleClient({
          payeeContains: token,
          category,
          flow,
          amountMin: min,
          amountMax: max,
          displayPayee: normalizeBudgetRuleDisplayPayee(displayPayee),
          onConflict: "update_existing",
        });
        setDuplicateRuleId(null);
        onSaved(result.row);
        toast.success(autopilotCopy.toast.updated);
        onOpenChange(false);
      } catch {
        toast.error(autopilotCopy.toast.saveFailed);
      }
    });
  }

  const title =
    mode === "create"
      ? autopilotCopy.form.createTitle
      : autopilotCopy.form.editTitle;
  const sourceLabel =
    mode === "edit" ? autopilotCopy.form.sourceLabel(rule?.source) : null;

  const displayPreview = (() => {
    const sample = matchPreview.samples[0];
    if (!sample) return null;
    const source = sample.bankPayee?.trim() || sample.payee;
    return budgetRuleDisplayPayeePreview(source, displayPayee);
  })();
  const showMatchStatus = payeeToken.length >= 2;
  const moreSummary = [
    amountMode === "exact"
      ? autopilotCopy.form.amountModeExact
      : amountMode === "range"
        ? autopilotCopy.form.amountModeRange
        : null,
    displayPayee.trim() || null,
  ]
    .filter(Boolean)
    .join(" · ");
  const atmTransfer = atmNeedle && isBudgetAccountTransferCategory(category);
  const categoryFieldHint = atmTransfer
    ? tinName
      ? autopilotCopy.form.atmTransferNamedHint(payeeToken, tinName)
      : autopilotCopy.form.atmTransferHint(payeeToken)
    : atmNeedle
      ? autopilotCopy.form.atmSpendingHint(payeeToken)
      : mode === "create"
        ? budgetCopy.categoryHint(category)
        : null;

  const formLabelClass =
    "budget-form-label text-xs font-medium tracking-normal normal-case";

  return (
    <>
      <BudgetSheetHeader
        title={title}
        subtitle={
          payeeToken.length >= 2
            ? autopilotCopy.form.summary(
                payeeToken,
                atmTransfer
                  ? autopilotCopy.chipPortemonnaie
                  : budgetCopy.categoryLabel(category),
              )
            : undefined
        }
      />

      <form
        id={formId}
        className="budget-sheet-form budget-form-body flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-y-contain px-4 py-4 md:px-6 md:py-5"
        onSubmit={handleSubmit}
      >
        {/* North Star: Centered Flow Switch + Grouped Hairline Card (Phone) / Edge-to-Edge Hairline Rows (Desktop). */}
        <div className="budget-form-stack space-y-4">
          {sourceLabel ? (
            <p
              className="captain-type-meta -mt-1 text-center text-muted-foreground/80 md:text-left"
              data-testid="budget-rule-source-label"
            >
              {sourceLabel}
            </p>
          ) : null}

          {mode === "create" ? (
            <div className="flex justify-center pt-0.5">
              <BudgetFlowSwitch
                label={autopilotCopy.form.typeLabel}
                labelClassName="sr-only"
                value={flow}
                onChange={handleFlowChange}
              />
            </div>
          ) : null}

          <div className="divide-y divide-border/50 overflow-hidden rounded-2xl border border-border/70 bg-card/70 md:rounded-none md:border-x-0 md:border-t md:border-b-0 md:bg-transparent">
            <div className="budget-form-field px-4 py-2.5 md:px-0 md:py-3">
              <Label htmlFor={payeeFieldId} className={formLabelClass}>
                {autopilotCopy.form.payeeLabel}
              </Label>
              <Input
                id={payeeFieldId}
                data-testid="rule-payee"
                name={`${formId}-payee`}
                value={payeeContains}
                onChange={(e) => setPayeeContains(e.target.value)}
                onFocus={() => {
                  setPayeeAutofillLock(false);
                  setPayeeFocused(true);
                }}
                onBlur={() => setPayeeFocused(false)}
                readOnly={payeeAutofillLock}
                className="budget-form-input h-11 w-full px-3 py-0 text-base"
                placeholder={autopilotCopy.form.payeePlaceholder}
                autoFocus={!isMobile && mode === "create"}
                autoComplete="off"
                spellCheck={false}
                autoCorrect="off"
                autoCapitalize="off"
              />
              {!scratch && payeeFocused && defaults.suggestions.length > 1 ? (
                <fieldset className="m-0 flex flex-wrap gap-1.5 border-0 p-0 pt-0.5">
                  <legend className="sr-only">
                    {autopilotCopy.form.suggestionsAria}
                  </legend>
                  {defaults.suggestions.map((suggestion) => {
                    const active = payeeToken === suggestion;
                    return (
                      <button
                        key={suggestion}
                        type="button"
                        className={cn(
                          "captain-touch rounded-md border px-2.5 py-1.5 captain-type-meta font-medium transition-colors",
                          active
                            ? "border-[var(--captain-gold)]/40 bg-[var(--captain-gold)]/10 text-[var(--captain-gold)]"
                            : "border-border/50 text-muted-foreground hover:border-border hover:text-foreground",
                        )}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => setPayeeContains(suggestion)}
                      >
                        {suggestion}
                      </button>
                    );
                  })}
                </fieldset>
              ) : null}
              {showMatchStatus ? (
                <p
                  className="budget-form-field__meta"
                  role="status"
                  aria-live="polite"
                >
                  {matchPreview.loading
                    ? autopilotCopy.form.matchPreviewLoading
                    : matchPreview.total > 0
                      ? autopilotCopy.form.matchPreview(matchPreview.total)
                      : autopilotCopy.form.matchPreviewEmpty}
                </p>
              ) : null}
            </div>

            <div className="px-4 py-2.5 md:px-0 md:py-3">
              <BudgetWritableCategoryField
                id={`${formId}-category`}
                fieldClassName="budget-form-field"
                label={autopilotCopy.form.categoryLabel}
                labelClassName={formLabelClass}
                ariaLabel={autopilotCopy.form.categoryLabel}
                className="budget-form-select captain-touch h-11 w-full"
                category={category}
                onCategoryChange={setCategory}
                options={categories}
                copy={budgetCopy}
                flow={flow}
                iconStyle={BUDGET_ACTUALS_CATEGORY_ICON_STYLE}
                hint={categoryFieldHint}
              />
            </div>

            {mode !== "create" ? (
              <div className="px-4 py-2.5 md:px-0 md:py-3">
                <BudgetFlowSwitch
                  label={autopilotCopy.form.typeLabel}
                  labelClassName={formLabelClass}
                  value={flow}
                  onChange={handleFlowChange}
                  readOnly
                  readOnlyText={
                    atmTransfer ? autopilotCopy.chipPortemonnaie : undefined
                  }
                />
              </div>
            ) : null}

            {ruleShowsLoanObligation({ category, linkedContractId }) ? (
              <div className="px-4 py-2.5 md:px-0 md:py-3">
                <LoanObligationLinks
                  anchor={{
                    kind: "rule",
                    id: mode === "edit" ? (rule?.id ?? null) : null,
                    payee: payeeContains,
                    contractId: linkedContractId,
                    amount:
                      amountMode === "exact"
                        ? (parseBudgetMoneyInput(exactAmount) ?? null)
                        : null,
                  }}
                  onContractIdChange={setLinkedContractId}
                />
              </div>
            ) : null}
          </div>

          {showMatchStatus && !matchPreview.loading ? (
            <BudgetRuleFormPreview
              title={autopilotCopy.form.previewTitle}
              samples={matchPreview.samples}
              total={matchPreview.total}
              category={category}
              moreLabel={autopilotCopy.form.previewMore}
            />
          ) : null}

          {mode === "create" && showApplyPast && atmNeedle ? (
            <p className="budget-form-field__meta leading-snug">
              {autopilotCopy.form.applyPastAtmHint}
            </p>
          ) : null}
          {mode === "create" &&
          showApplyPast &&
          !atmNeedle &&
          matchPreview.total > 0 ? (
            // Decide about past bookings right under the bookings it changes.
            <button
              type="button"
              role="switch"
              aria-checked={applyPast}
              disabled={matchPreview.loading}
              data-testid="budget-rule-apply-past"
              onClick={() => setApplyPast((prev) => !prev)}
              className="captain-touch captain-focus-ring flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border border-border/70 bg-card/70 px-3.5 py-2.5 text-left transition-colors hover:bg-muted/30 disabled:opacity-50"
            >
              <span className="min-w-0 space-y-0.5">
                <span className="block text-sm font-medium leading-snug text-foreground">
                  {autopilotCopy.form.applyPastLabel(matchPreview.total)}
                </span>
                <span className="budget-form-field__meta block leading-snug">
                  {autopilotCopy.form.applyPastHint}
                </span>
              </span>
              <span
                aria-hidden
                className={cn(
                  "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors",
                  applyPast ? "bg-[var(--captain-gold)]" : "bg-muted",
                )}
              >
                <span
                  className={cn(
                    "inline-block size-4.5 rounded-full bg-white shadow-xs transition-transform",
                    applyPast ? "translate-x-5.5" : "translate-x-1",
                  )}
                />
              </span>
            </button>
          ) : null}

          <details
            className="budget-form-advanced captain-disclosure group"
            open={moreOpen}
            onToggle={(event) =>
              setMoreOpen((event.target as HTMLDetailsElement).open)
            }
          >
            <summary className="captain-touch captain-type-meta flex min-h-11 cursor-pointer list-none items-center gap-1.5 py-2 font-medium text-muted-foreground/80 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/35 sm:min-h-10 [&::-webkit-details-marker]:hidden">
              <ChevronDown
                className="size-3.5 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none"
                aria-hidden
              />
              <span className="min-w-0 truncate">
                {autopilotCopy.form.moreOptions}
                {!moreOpen && moreSummary ? ` · ${moreSummary}` : null}
              </span>
            </summary>
            <div className="captain-disclosure__panel">
              <div className="budget-form-advanced__body space-y-5">
                <div className="budget-form-field">
                  <Label className={formLabelClass}>
                    {autopilotCopy.form.amountModeLabel}
                  </Label>
                  <SegmentedControl
                    aria-label={autopilotCopy.form.amountModeLabel}
                    options={amountModeOptions}
                    value={amountMode}
                    onChange={setAmountMode}
                  />
                  {amountMode === "any" ? null : (
                    <p className="budget-form-field__meta">
                      {amountMode === "exact"
                        ? autopilotCopy.form.amountModeExactHint
                        : autopilotCopy.form.amountModeRangeHint}
                    </p>
                  )}
                </div>

                {amountMode === "exact" ? (
                  <MoneyAmountField
                    id={`${formId}-exact-amount`}
                    label={autopilotCopy.form.exactAmount}
                    value={exactAmount}
                    onChange={setExactAmount}
                    maxFractionDigits={
                      BUDGET_MONEY_INPUT_FORMAT.maxFractionDigits
                    }
                    minFractionDigits={
                      BUDGET_MONEY_INPUT_FORMAT.minFractionDigits
                    }
                    grouping={BUDGET_MONEY_INPUT_FORMAT.grouping}
                  />
                ) : null}

                {amountMode === "range" ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <MoneyAmountField
                      id={`${formId}-amount-min`}
                      label={autopilotCopy.form.minAmount}
                      value={amountMin}
                      onChange={setAmountMin}
                      maxFractionDigits={
                        BUDGET_MONEY_INPUT_FORMAT.maxFractionDigits
                      }
                      minFractionDigits={
                        BUDGET_MONEY_INPUT_FORMAT.minFractionDigits
                      }
                      grouping={BUDGET_MONEY_INPUT_FORMAT.grouping}
                    />
                    <MoneyAmountField
                      id={`${formId}-amount-max`}
                      label={autopilotCopy.form.maxAmount}
                      value={amountMax}
                      onChange={setAmountMax}
                      maxFractionDigits={
                        BUDGET_MONEY_INPUT_FORMAT.maxFractionDigits
                      }
                      minFractionDigits={
                        BUDGET_MONEY_INPUT_FORMAT.minFractionDigits
                      }
                      grouping={BUDGET_MONEY_INPUT_FORMAT.grouping}
                    />
                  </div>
                ) : null}

                <div className="budget-form-field">
                  <Label
                    htmlFor="rule-display-payee"
                    className={formLabelClass}
                  >
                    {autopilotCopy.form.displayPayeeLabel}
                  </Label>
                  <Input
                    id="rule-display-payee"
                    name={`${formId}-display-payee`}
                    value={displayPayee}
                    onChange={(e) => setDisplayPayee(e.target.value)}
                    className="budget-form-input h-11 w-full py-0 px-3"
                    placeholder={autopilotCopy.form.displayPayeePlaceholder}
                    autoComplete="off"
                    spellCheck={false}
                    autoCorrect="off"
                    autoCapitalize="off"
                    maxLength={BUDGET_RULE_DISPLAY_PAYEE_MAX}
                  />
                  <p className="budget-form-field__meta">
                    {displayPreview
                      ? autopilotCopy.form.displayPayeePreview(
                          displayPreview.before,
                          displayPreview.after,
                        )
                      : autopilotCopy.form.displayPayeeHint(
                          payeeContains.trim(),
                        )}
                  </p>
                </div>
              </div>
            </div>
          </details>
        </div>
      </form>

      <BudgetSheetFooter>
        <BudgetSheetFooterSplit
          cancelLabel={budgetCopy.form.cancel}
          onCancel={() => onOpenChange(false)}
          submitLabel={
            mode === "create"
              ? autopilotCopy.form.saveCreate
              : autopilotCopy.form.saveUpdate
          }
          savingLabel={autopilotCopy.form.saving}
          saving={saving}
          submitDisabled={nothingToSave}
          formId={formId}
        />
      </BudgetSheetFooter>

      <BudgetRuleDuplicateDialog
        open={duplicateRuleId != null}
        onOpenChange={(next) => {
          if (!next) setDuplicateRuleId(null);
        }}
        loading={duplicateBusy}
        onAction={(action) => void handleDuplicateAction(action)}
      />
    </>
  );
}

export function BudgetRuleFormSheet({
  open,
  mode,
  rule,
  initialPayee = "",
  sourcePayee,
  initialCategory,
  initialFlow = "expense",
  initialAmount,
  initialAmountMin,
  initialAmountMax,
  initialAmountMode,
  initialLinkedContractId,
  showApplyPast = false,
  suppressSuccessToast = false,
  createSource,
  instanceId = 0,
  scratch = false,
  onOpenChange,
  onSaved,
}: BudgetRuleFormSheetProps) {
  const defaults = useMemo(
    () =>
      buildBudgetRuleFormDefaults({
        mode,
        scratch,
        rule,
        initialPayee,
        sourcePayee,
        initialCategory,
        initialFlow,
        initialAmount,
        initialAmountMin,
        initialAmountMax,
        initialAmountMode,
      }),
    [
      mode,
      scratch,
      rule,
      initialPayee,
      sourcePayee,
      initialCategory,
      initialFlow,
      initialAmount,
      initialAmountMin,
      initialAmountMax,
      initialAmountMode,
    ],
  );

  const formKey = budgetRuleFormMountKey({
    open,
    instanceId,
    mode,
    ruleId: mode === "edit" ? (rule?.id ?? null) : null,
  });

  return (
    <BudgetSheet open={open} onOpenChange={onOpenChange} dismiss="drag">
      {open ? (
        <BudgetRuleFormBody
          key={formKey}
          mode={mode}
          rule={rule}
          defaults={defaults}
          scratch={scratch}
          initialLinkedContractId={initialLinkedContractId}
          showApplyPast={showApplyPast}
          suppressSuccessToast={suppressSuccessToast}
          createSource={createSource}
          onOpenChange={onOpenChange}
          onSaved={onSaved}
        />
      ) : null}
    </BudgetSheet>
  );
}

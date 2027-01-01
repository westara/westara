"use client";

import { Loader2, Sparkles } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { BudgetCategoryTile } from "@/components/captain/budget/budget-category-tile";
import { BudgetRulesSuggestCashFields } from "@/components/captain/budget/budget-rules-suggest-cash-fields";
import {
  BudgetSheet,
  BudgetSheetBody,
  BudgetSheetFooter,
  BudgetSheetHeader,
} from "@/components/captain/budget/budget-sheet-shell";
import { BudgetWritableCategoryField } from "@/components/captain/budget/budget-writable-category-field";
import { CaptainDecisionRow } from "@/components/captain/captain-decision-row";
import {
  AiGeneratedNote,
  AiGeneratedTag,
} from "@/components/captain/intelligence/ai-generated-label";
import { ProfileToggleSwitch } from "@/components/captain/profile-toggle-switch";
import { Button } from "@/components/ui/button";
import { LocaleNumberInput } from "@/components/ui/german-number-input";
import { Input } from "@/components/ui/input";
import { useBudgetAutopilotCopy } from "@/hooks/use-budget-autopilot-copy";
import { useBudgetCategoryOptions } from "@/hooks/use-budget-category-options";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useBudgetCustomCategories } from "@/hooks/use-budget-custom-categories";
import { isCashWithdrawalRuleNeedle } from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import {
  BUDGET_ACCOUNT_TRANSFER_CATEGORY,
  type BudgetFlow,
} from "@/lib/captain/budget/budget-categories-shared";
import { BUDGET_ACTUALS_CATEGORY_ICON_STYLE } from "@/lib/captain/budget/budget-category-icons-shared";
import {
  BUDGET_MONEY_INPUT_FORMAT,
  formatBudgetMoneyInput,
  parseBudgetMoneyInput,
} from "@/lib/captain/budget/budget-money-input-shared";
import {
  acceptBudgetRuleSuggestionsClient,
  type SuggestBudgetRulesClientResult,
  suggestBudgetRulesClient,
} from "@/lib/captain/budget/budget-rules-client-shared";
import type { BudgetRuleRow } from "@/lib/captain/budget/budget-rules-shared";
import {
  type BudgetRuleSuggestion,
  type BudgetRuleSuggestPreviewTx,
  type BudgetRulesCoverageStats,
  computeRulesCoverageStats,
  countUncoveredRuleMatches,
} from "@/lib/captain/budget/budget-rules-suggest-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";
import type { BudgetRulesAcceptSuggestionsInput } from "@/lib/validations/budget-rules";

const CHECKBOX_CLASS =
  "size-5 shrink-0 rounded border-border accent-[var(--captain-gold)]";

export type BudgetRulesSuggestSheetSource =
  | { kind: "import_batch"; transactionIds: string[]; yearMonth?: string }
  | { kind: "history"; yearMonth?: string };

type EditableSuggestion = BudgetRuleSuggestion & {
  selected: boolean;
  clientKey: string;
  /** Category at suggestion time. The chip stays put when the captain edits. */
  proposedCategory: string;
  cashMode: "spending" | "transfer";
  cashTinSource: "existing" | "new";
  destinationAccountId: string | null;
  newCashAccountName: string;
};

type BudgetRulesSuggestSheetProps = {
  open: boolean;
  source: BudgetRulesSuggestSheetSource | null;
  onOpenChange: (open: boolean) => void;
  onAccepted?: (result: {
    created: string[];
    updated: string[];
    applied: number;
    rules: BudgetRuleRow[];
  }) => void;
  /** Prefetched result (e.g. post-import) — skips the first network round-trip. */
  initialResult?: SuggestBudgetRulesClientResult | null;
};

function confidenceBadgeClass(
  confidence: BudgetRuleSuggestion["confidence"],
): string {
  if (confidence === "high") {
    return "border border-[var(--captain-positive-border)]/40 bg-[var(--captain-positive-bg)] text-[var(--captain-positive-text)]";
  }
  if (confidence === "medium") {
    return "border border-[var(--captain-gold)]/25 bg-[var(--captain-gold)]/10 text-[var(--captain-gold-dim)]";
  }
  return "border border-border/50 bg-muted/60 text-muted-foreground";
}

/** Empty, zero or unreadable means any amount. */
function parseRuleBound(raw: string): number | null {
  const amount = parseBudgetMoneyInput(raw);
  if (amount == null || amount <= 0) return null;
  return Math.round(amount * 100) / 100;
}

function recountMatch(
  item: Pick<
    EditableSuggestion,
    "payeeContains" | "amountMin" | "amountMax" | "category" | "flow"
  >,
  preview: readonly BudgetRuleSuggestPreviewTx[],
  rules: readonly BudgetRuleRow[],
): number {
  if (preview.length === 0) return 0;
  return countUncoveredRuleMatches(
    {
      payeeContains: item.payeeContains.trim().toLowerCase(),
      amountMin: item.amountMin ?? null,
      amountMax: item.amountMax ?? null,
      category: item.category,
      flow: item.flow,
    },
    preview,
    rules,
  );
}

function CoverageMeter({
  coverage,
  label,
  projectedLabel,
}: {
  coverage: BudgetRulesCoverageStats | null;
  label: string;
  projectedLabel: string;
}) {
  if (!coverage || coverage.coveragePct == null) return null;
  const current = coverage.coveragePct;
  const projected = coverage.projectedCoveragePct ?? current;
  return (
    <div className="space-y-2 border-b border-border/35 pb-3">
      <div className="flex items-center justify-between gap-2">
        <span className="captain-type-label text-muted-foreground">
          {label}
        </span>
        <span className="font-mono text-sm font-medium tabular-nums text-foreground">
          {current}
          {"\u00a0"}%
          {projected !== current ? (
            <span className="text-[var(--captain-gold)]">
              {" "}
              → {projected}
              {"\u00a0"}%
            </span>
          ) : null}
        </span>
      </div>
      <div
        className="relative h-1.5 overflow-hidden rounded-full bg-muted/80"
        aria-hidden
      >
        <div
          className="absolute inset-y-0 left-0 rounded-full bg-muted-foreground/20 transition-[width] duration-[var(--duration-captain-step)] ease-[var(--ease-captain-calm)]"
          style={{ width: `${Math.min(100, Math.max(0, projected))}%` }}
        />
        <div
          className="absolute inset-y-0 left-0 rounded-full bg-[var(--captain-gold)]/75 transition-[width] duration-[var(--duration-captain-step)] ease-[var(--ease-captain-calm)]"
          style={{ width: `${Math.min(100, Math.max(0, current))}%` }}
        />
      </div>
      <span className="sr-only">{projectedLabel}</span>
      {projected !== current ? (
        <p className="captain-type-meta text-muted-foreground">
          {projectedLabel}
        </p>
      ) : null}
    </div>
  );
}

function seedItems(
  result: SuggestBudgetRulesClientResult,
): EditableSuggestion[] {
  const tinId = result.portemonnaieAccountId;
  return result.suggestions.map((s, index) => {
    const intoTin = s.cashWithdrawal === true && Boolean(tinId);
    return {
      ...s,
      selected: s.confidence === "high",
      clientKey: `${s.clusterId}-${index}`,
      proposedCategory: s.category,
      category: intoTin ? BUDGET_ACCOUNT_TRANSFER_CATEGORY : s.category,
      cashMode: intoTin ? ("transfer" as const) : ("spending" as const),
      cashTinSource: "existing" as const,
      destinationAccountId: intoTin ? tinId : null,
      newCashAccountName: "",
    };
  });
}

function BudgetRulesSuggestSheetBody({
  source,
  onOpenChange,
  onAccepted,
  initialResult,
}: {
  source: BudgetRulesSuggestSheetSource;
  onOpenChange: (open: boolean) => void;
  onAccepted?: BudgetRulesSuggestSheetProps["onAccepted"];
  initialResult?: SuggestBudgetRulesClientResult | null;
}) {
  const formId = useId();
  const autopilotCopy = useBudgetAutopilotCopy();
  const budgetCopy = useBudgetCopy();
  const suggestCopy = autopilotCopy.suggest;

  const [loading, setLoading] = useState(() => !initialResult);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<EditableSuggestion[]>(() =>
    initialResult ? seedItems(initialResult) : [],
  );
  const [baseCoverage, setBaseCoverage] =
    useState<BudgetRulesCoverageStats | null>(
      () => initialResult?.coverage ?? null,
    );
  const [previewTxs, setPreviewTxs] = useState<BudgetRuleSuggestPreviewTx[]>(
    () => initialResult?.previewTransactions ?? [],
  );
  const [rulesSnapshot, setRulesSnapshot] = useState<BudgetRuleRow[]>(
    () => initialResult?.rulesSnapshot ?? [],
  );
  const [grokUsed, setGrokUsed] = useState(
    () => initialResult?.grokSuggestionsUsed === true,
  );
  const [portemonnaieAccountId, setPortemonnaieAccountId] = useState<
    string | null
  >(() => initialResult?.portemonnaieAccountId ?? null);
  const [applyToPast, setApplyToPast] = useState(false);
  const cashOnly =
    items.length > 0 && items.every((item) => item.cashWithdrawal);
  const [empty, setEmpty] = useState(
    () => (initialResult?.suggestions.length ?? 0) === 0 && !!initialResult,
  );

  const applyResult = useCallback((result: SuggestBudgetRulesClientResult) => {
    if (result.suggestions.length === 0) {
      setItems([]);
      setBaseCoverage(result.coverage);
      setPreviewTxs(result.previewTransactions);
      setRulesSnapshot(result.rulesSnapshot);
      setGrokUsed(result.grokSuggestionsUsed);
      setPortemonnaieAccountId(result.portemonnaieAccountId ?? null);
      setEmpty(true);
      setError(null);
      return;
    }
    setItems(seedItems(result));
    setBaseCoverage(result.coverage);
    setPreviewTxs(result.previewTransactions);
    setRulesSnapshot(result.rulesSnapshot);
    setGrokUsed(result.grokSuggestionsUsed);
    setPortemonnaieAccountId(result.portemonnaieAccountId ?? null);
    setEmpty(false);
    setError(null);
  }, []);

  const loadSuggestions = useCallback(async () => {
    await withBusy(setLoading, async () => {
      try {
        const result = await suggestBudgetRulesClient({
          source: source.kind,
          transactionIds:
            source.kind === "import_batch" ? source.transactionIds : undefined,
          yearMonth: source.yearMonth,
        });
        applyResult(result);
      } catch (err) {
        setError(err instanceof Error ? err.message : suggestCopy.loadFailed);
        setItems([]);
        setBaseCoverage(null);
        setEmpty(false);
      }
    });
  }, [applyResult, source, suggestCopy.loadFailed]);

  useEffect(() => {
    if (initialResult) return;
    let cancelled = false;
    // Yield so loadSuggestions setState is not synchronous from the effect body.
    void Promise.resolve().then(() => {
      if (!cancelled) void loadSuggestions();
    });
    return () => {
      cancelled = true;
    };
  }, [initialResult, loadSuggestions]);

  const selectedItems = useMemo(
    () => items.filter((item) => item.selected && item.action !== "skip"),
    [items],
  );

  const liveCoverage = useMemo(() => {
    if (previewTxs.length === 0 || rulesSnapshot.length === 0) {
      if (!baseCoverage) return null;
      // Adjust projected from selected match counts when sample missing
      if (selectedItems.length === 0) {
        return {
          ...baseCoverage,
          projectedCoveredCount: baseCoverage.coveredCount,
          projectedCoveragePct: baseCoverage.coveragePct,
        };
      }
      return baseCoverage;
    }
    return computeRulesCoverageStats(
      previewTxs,
      rulesSnapshot,
      selectedItems.map((s) => ({
        action: s.action,
        payeeContains: s.payeeContains,
        amountMin: s.amountMin ?? null,
        amountMax: s.amountMax ?? null,
        category: s.category,
        flow: s.flow,
        priority: s.priority,
        rationale: s.rationale,
        matchPreviewCount: s.matchPreviewCount,
        confidence: s.confidence,
        existingRuleId: s.existingRuleId,
        clusterId: s.clusterId,
      })),
    );
  }, [baseCoverage, previewTxs, rulesSnapshot, selectedItems]);

  const expenseCategories = useBudgetCategoryOptions("expense");
  const incomeCategories = useBudgetCategoryOptions("income");
  const { persistNewCategories } = useBudgetCustomCategories();

  const suggestionSections = useMemo(() => {
    const expenseItems = items.filter((item) => item.flow !== "income");
    const incomeItems = items.filter((item) => item.flow === "income");
    if (expenseItems.length > 0 && incomeItems.length > 0) {
      return [
        {
          key: "expense",
          title: suggestCopy.sectionExpense,
          rows: expenseItems,
        },
        {
          key: "income",
          title: suggestCopy.sectionIncome,
          rows: incomeItems,
        },
      ];
    }
    return [{ key: "all", title: null as string | null, rows: items }];
  }, [items, suggestCopy.sectionExpense, suggestCopy.sectionIncome]);

  function updateItem(clientKey: string, patch: Partial<EditableSuggestion>) {
    setItems((current) =>
      current.map((item) => {
        if (item.clientKey !== clientKey) return item;
        const next = { ...item, ...patch };
        if (previewTxs.length > 0) {
          next.matchPreviewCount = recountMatch(
            next,
            previewTxs,
            rulesSnapshot,
          );
        }
        return next;
      }),
    );
  }

  function selectHighConfidence() {
    setItems((current) =>
      current.map((item) => ({
        ...item,
        selected: item.confidence === "high",
      })),
    );
  }

  function selectAll() {
    setItems((current) => current.map((item) => ({ ...item, selected: true })));
  }

  function selectNone() {
    setItems((current) =>
      current.map((item) => ({ ...item, selected: false })),
    );
  }

  async function handleAccept() {
    if (selectedItems.length === 0) return;
    await withBusy(setSaving, async () => {
      try {
        const suggestions: BudgetRulesAcceptSuggestionsInput["suggestions"] =
          [];
        for (const item of selectedItems) {
          if (!item.cashWithdrawal) {
            suggestions.push({
              action: item.action,
              payeeContains: item.payeeContains.trim().toLowerCase(),
              amountMin: item.amountMin ?? null,
              amountMax: item.amountMax ?? null,
              category: item.category,
              flow: item.flow,
              priority: item.priority,
              rationale: item.rationale,
              matchPreviewCount: item.matchPreviewCount,
              confidence: item.confidence,
              existingRuleId: item.existingRuleId,
              clusterId: item.clusterId,
            });
            continue;
          }
          const displayPayee = suggestCopy.cashTitle;
          if (!isCashWithdrawalRuleNeedle(item.payeeContains)) {
            toast.error(suggestCopy.cashNeedAccount);
            return;
          }
          const intoTin = item.cashMode === "transfer";
          suggestions.push({
            action: item.action,
            payeeContains: item.payeeContains.trim().toLowerCase(),
            amountMin: null,
            amountMax: null,
            category: intoTin
              ? BUDGET_ACCOUNT_TRANSFER_CATEGORY
              : item.category,
            flow: "expense" as const,
            priority: item.priority,
            rationale: item.rationale,
            matchPreviewCount: item.matchPreviewCount,
            confidence: item.confidence,
            existingRuleId: item.existingRuleId,
            clusterId: item.clusterId,
            displayPayee: intoTin ? null : displayPayee,
            destinationAccountId: intoTin
              ? (item.destinationAccountId ?? portemonnaieAccountId)
              : null,
            hostAccountIds: item.hostAccountIds,
          });
        }
        await persistNewCategories(
          suggestions.map((item) => ({
            label: item.category,
            flow: item.flow,
          })),
        );
        const result = await acceptBudgetRuleSuggestionsClient({
          suggestions,
          applyToPast,
          sourceTransactionIds:
            source.kind === "import_batch" ? source.transactionIds : undefined,
        });

        const saved = result.created.length + result.updated.length;
        if (saved === 0) {
          toast.message(suggestCopy.successNone);
        } else if (result.applied > 0) {
          toast.success(suggestCopy.successWithApply(saved, result.applied));
        } else {
          toast.success(suggestCopy.success(saved));
        }

        onAccepted?.(result);
        onOpenChange(false);
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : suggestCopy.acceptFailed,
        );
      }
    });
  }

  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
      data-testid="budget-rules-suggest-sheet"
    >
      <BudgetSheetHeader
        title={cashOnly ? suggestCopy.cashDetectedTitle : suggestCopy.title}
        subtitle={
          cashOnly
            ? suggestCopy.cashDetectedBody
            : grokUsed
              ? `${suggestCopy.subtitle} · ${suggestCopy.grokRefined}`
              : suggestCopy.subtitle
        }
      />
      <BudgetSheetBody className="gap-3.5">
        {loading ? (
          <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            {suggestCopy.loading}
          </div>
        ) : error ? (
          <div className="space-y-3 py-4">
            <p className="text-sm text-destructive">{error}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                void loadSuggestions();
              }}
            >
              {suggestCopy.retry}
            </Button>
          </div>
        ) : empty ? (
          <p className="py-6 text-sm text-muted-foreground">
            {suggestCopy.empty}
          </p>
        ) : (
          <>
            {cashOnly ? null : (
              <CoverageMeter
                coverage={liveCoverage}
                label={suggestCopy.coverageLabel}
                projectedLabel={suggestCopy.coverageProjected}
              />
            )}

            {grokUsed && !cashOnly ? (
              <p className="captain-type-meta text-muted-foreground">
                {suggestCopy.grokRefinedHint}
              </p>
            ) : null}
            {cashOnly ? null : (
              <div className="flex flex-wrap items-center gap-x-1 gap-y-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="captain-touch h-11 px-3 captain-type-meta sm:h-9 sm:px-2.5"
                  onClick={selectHighConfidence}
                >
                  {suggestCopy.selectHigh}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="captain-touch h-11 px-3 captain-type-meta sm:h-9 sm:px-2.5"
                  onClick={selectAll}
                >
                  {suggestCopy.selectAll}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="captain-touch h-11 px-3 captain-type-meta sm:h-9 sm:px-2.5"
                  onClick={selectNone}
                >
                  {suggestCopy.selectNone}
                </Button>
              </div>
            )}

            <ul
              className="list-none space-y-3 p-0"
              aria-label={suggestCopy.listAria}
              data-testid="budget-rules-suggest-list"
            >
              {suggestionSections.map((section) => (
                <li key={section.key} className="list-none space-y-2.5">
                  {section.title ? (
                    <p className="captain-type-label text-muted-foreground">
                      {section.title}
                    </p>
                  ) : null}
                  <ul className="list-none space-y-3 p-0">
                    {section.rows.map((item) => {
                      const categories =
                        item.flow === "income"
                          ? incomeCategories
                          : expenseCategories;
                      const isIncome = item.flow === "income";
                      return (
                        <li
                          key={item.clientKey}
                          className={cn(
                            "rounded-lg border border-border/50 p-3.5 transition-colors sm:p-4",
                            item.selected
                              ? "border-[var(--captain-gold)]/25 bg-[color-mix(in_srgb,var(--captain-gold)_5%,transparent)]"
                              : "bg-card dark:bg-[var(--surface-2)]",
                          )}
                          data-testid="budget-rules-suggest-row"
                          {...(item.origin === "grok"
                            ? { "data-ai-generated": "true" }
                            : {})}
                        >
                          <div className="flex items-start gap-2 sm:gap-3">
                            <label className="captain-touch flex size-11 shrink-0 items-center justify-center">
                              <input
                                type="checkbox"
                                className={CHECKBOX_CLASS}
                                checked={item.selected}
                                onChange={() =>
                                  updateItem(item.clientKey, {
                                    selected: !item.selected,
                                  })
                                }
                                aria-label={suggestCopy.selectRowAria(
                                  item.payeeContains,
                                )}
                              />
                            </label>
                            <BudgetCategoryTile
                              category={item.category}
                              flow={item.flow}
                            />
                            <div className="min-w-0 flex-1 space-y-3 sm:space-y-2.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="rounded-md border border-border/50 bg-muted/70 px-1.5 py-0.5 captain-type-meta font-medium text-foreground">
                                  {item.cashWithdrawal
                                    ? suggestCopy.cashTitle
                                    : isIncome
                                      ? suggestCopy.flowIncome
                                      : suggestCopy.flowExpense}
                                </span>
                                <span
                                  className={cn(
                                    "rounded-md px-1.5 py-0.5 captain-type-meta font-medium",
                                    confidenceBadgeClass(item.confidence),
                                  )}
                                >
                                  {suggestCopy.confidence[item.confidence]}
                                </span>
                                <span className="rounded-md bg-muted/80 px-1.5 py-0.5 captain-type-meta font-medium text-muted-foreground">
                                  {item.action === "update"
                                    ? suggestCopy.actionUpdate
                                    : suggestCopy.actionCreate}
                                </span>
                                <span className="captain-type-meta text-muted-foreground">
                                  {suggestCopy.willMatch(
                                    item.matchPreviewCount,
                                  )}
                                </span>
                                {item.origin === "grok" ? (
                                  <AiGeneratedTag />
                                ) : null}
                              </div>

                              <div className="grid gap-2 sm:grid-cols-2">
                                <div className="space-y-1">
                                  <label
                                    className="captain-type-meta text-muted-foreground"
                                    htmlFor={`${formId}-${item.clientKey}-needle`}
                                  >
                                    {suggestCopy.needleLabel}
                                  </label>
                                  <Input
                                    id={`${formId}-${item.clientKey}-needle`}
                                    value={item.payeeContains}
                                    readOnly={item.cashWithdrawal === true}
                                    onChange={(e) =>
                                      updateItem(item.clientKey, {
                                        payeeContains: e.target.value,
                                      })
                                    }
                                    className="captain-touch h-11 font-mono text-sm sm:h-9 read-only:text-muted-foreground"
                                    maxLength={64}
                                  />
                                </div>
                                {item.cashWithdrawal ? null : (
                                  <BudgetWritableCategoryField
                                    id={`${formId}-${item.clientKey}-cat`}
                                    fieldClassName="space-y-1"
                                    label={suggestCopy.categoryLabel}
                                    labelClassName="captain-type-meta text-muted-foreground"
                                    ariaLabel={suggestCopy.categoryLabel}
                                    className="budget-form-select captain-touch h-11 w-full min-h-11 sm:h-10 sm:min-h-10"
                                    category={item.category}
                                    onCategoryChange={(category) => {
                                      const flow: BudgetFlow =
                                        item.flow === "income"
                                          ? "income"
                                          : "expense";
                                      updateItem(item.clientKey, {
                                        category,
                                        flow,
                                      });
                                    }}
                                    options={categories}
                                    copy={budgetCopy}
                                    flow={
                                      item.flow === "income"
                                        ? "income"
                                        : "expense"
                                    }
                                    suggestionValue={item.proposedCategory}
                                    iconStyle={
                                      BUDGET_ACTUALS_CATEGORY_ICON_STYLE
                                    }
                                  />
                                )}
                              </div>
                              {item.cashWithdrawal ? (
                                <BudgetRulesSuggestCashFields
                                  formId={formId}
                                  clientKey={item.clientKey}
                                  cashMode={item.cashMode}
                                  hasPortemonnaie={Boolean(
                                    portemonnaieAccountId,
                                  )}
                                  category={item.category}
                                  categories={categories}
                                  suggestionValue={item.proposedCategory}
                                  budgetCopy={budgetCopy}
                                  copy={suggestCopy}
                                  onPatch={(patch) =>
                                    updateItem(item.clientKey, {
                                      ...patch,
                                      destinationAccountId:
                                        patch.cashMode === "transfer"
                                          ? portemonnaieAccountId
                                          : patch.cashMode === "spending"
                                            ? null
                                            : patch.destinationAccountId,
                                    })
                                  }
                                />
                              ) : null}

                              {item.cashWithdrawal ? null : (
                                <div className="grid grid-cols-2 gap-2">
                                  <div className="space-y-1">
                                    <label
                                      className="captain-type-meta text-muted-foreground"
                                      htmlFor={`${formId}-${item.clientKey}-min`}
                                    >
                                      {suggestCopy.amountMinLabel}
                                    </label>
                                    <LocaleNumberInput
                                      id={`${formId}-${item.clientKey}-min`}
                                      placeholder={
                                        suggestCopy.amountAnyPlaceholder
                                      }
                                      value={formatBudgetMoneyInput(
                                        item.amountMin,
                                      )}
                                      onChange={(raw) =>
                                        updateItem(item.clientKey, {
                                          amountMin: parseRuleBound(raw),
                                        })
                                      }
                                      {...BUDGET_MONEY_INPUT_FORMAT}
                                      parseValue={parseBudgetMoneyInput}
                                      className="captain-touch h-11 font-mono text-sm sm:h-9"
                                    />
                                  </div>
                                  <div className="space-y-1">
                                    <label
                                      className="captain-type-meta text-muted-foreground"
                                      htmlFor={`${formId}-${item.clientKey}-max`}
                                    >
                                      {suggestCopy.amountMaxLabel}
                                    </label>
                                    <LocaleNumberInput
                                      id={`${formId}-${item.clientKey}-max`}
                                      placeholder={
                                        suggestCopy.amountAnyPlaceholder
                                      }
                                      value={formatBudgetMoneyInput(
                                        item.amountMax,
                                      )}
                                      onChange={(raw) =>
                                        updateItem(item.clientKey, {
                                          amountMax: parseRuleBound(raw),
                                        })
                                      }
                                      {...BUDGET_MONEY_INPUT_FORMAT}
                                      parseValue={parseBudgetMoneyInput}
                                      className="captain-touch h-11 font-mono text-sm sm:h-9"
                                    />
                                  </div>
                                </div>
                              )}

                              {item.cashWithdrawal ? (
                                <div className="space-y-1">
                                  {cashOnly ? null : (
                                    <p className="captain-type-meta leading-relaxed text-foreground">
                                      {suggestCopy.cashDetectedBody}
                                    </p>
                                  )}
                                  <p className="captain-type-meta leading-relaxed text-muted-foreground">
                                    {suggestCopy.cashHint}
                                  </p>
                                </div>
                              ) : (
                                <p className="captain-type-meta leading-relaxed text-muted-foreground">
                                  {item.rationale}
                                </p>
                              )}
                              {item.examplePayees &&
                              item.examplePayees.length > 0 ? (
                                <p className="line-clamp-2 captain-type-meta text-muted-foreground/75">
                                  {suggestCopy.examplesLabel}:{" "}
                                  {item.examplePayees
                                    .map((p) => p.slice(0, 36))
                                    .join(" · ")}
                                </p>
                              ) : null}
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </li>
              ))}
            </ul>
            {/* Once, under the list (Legal §2); chips stay on Grok rows. */}
            {items.some((item) => item.origin === "grok") ? (
              <AiGeneratedNote />
            ) : null}
          </>
        )}
      </BudgetSheetBody>
      <BudgetSheetFooter>
        {!loading && !error && !empty && !cashOnly ? (
          <div className="flex items-start justify-between gap-3 pb-1">
            <div className="min-w-0">
              <p className="text-sm font-medium leading-snug text-foreground">
                {suggestCopy.applyPastLabel}
              </p>
              <p className="captain-type-meta mt-0.5 text-muted-foreground">
                {suggestCopy.applyPastHint}
              </p>
            </div>
            <div className="flex h-11 shrink-0 items-center">
              <ProfileToggleSwitch
                checked={applyToPast}
                ariaLabel={suggestCopy.applyPastLabel}
                onCheckedChange={setApplyToPast}
              />
            </div>
          </div>
        ) : null}
        <CaptainDecisionRow>
          <Button
            type="button"
            variant="outline"
            className="captain-touch h-11 w-full"
            disabled={saving}
            onClick={() => onOpenChange(false)}
          >
            {suggestCopy.cancel}
          </Button>
          <Button
            variant="gold"
            type="button"
            className="captain-touch h-11 w-full captain-bg-gold captain-bg-gold-hover captain-text-on-gold gap-1.5"
            disabled={saving || loading || empty || selectedItems.length === 0}
            onClick={() => void handleAccept()}
            data-testid="budget-rules-suggest-accept"
          >
            {saving ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <Sparkles className="size-4" aria-hidden />
            )}
            {selectedItems.length === 0
              ? suggestCopy.acceptZero
              : suggestCopy.accept(selectedItems.length)}
          </Button>
        </CaptainDecisionRow>
      </BudgetSheetFooter>
    </div>
  );
}

export function BudgetRulesSuggestSheet({
  open,
  source,
  onOpenChange,
  onAccepted,
  initialResult = null,
}: BudgetRulesSuggestSheetProps) {
  const bodyKey = useMemo(() => {
    if (!source) return "closed";
    const seed = initialResult
      ? `seed-${initialResult.suggestions.length}-${initialResult.grokSuggestionsUsed}`
      : "fetch";
    if (source.kind === "import_batch") {
      return `import|${source.yearMonth ?? ""}|${source.transactionIds.length}|${source.transactionIds[0] ?? ""}|${seed}`;
    }
    return `history|${source.yearMonth ?? "all"}|${seed}`;
  }, [source, initialResult]);

  return (
    <BudgetSheet open={open} onOpenChange={onOpenChange} wide dismiss="drag">
      {open && source ? (
        <BudgetRulesSuggestSheetBody
          key={bodyKey}
          source={source}
          onOpenChange={onOpenChange}
          onAccepted={onAccepted}
          initialResult={initialResult}
        />
      ) : null}
    </BudgetSheet>
  );
}

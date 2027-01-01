"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronRight, ClipboardList, Loader2, Sparkles } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { BudgetDraftBasisNote } from "@/components/captain/budget/budget-draft-basis-note";
import { BudgetDraftFromActualsPreview } from "@/components/captain/budget/budget-draft-from-actuals-preview";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { budgetDraftBasis } from "@/lib/captain/budget/budget-draft-basis-shared";
import {
  type BudgetDraftCadenceHint,
  budgetDraftCadenceHintsFromRows,
} from "@/lib/captain/budget/budget-draft-cadence-shared";
import { persistBudgetDraftFromActuals } from "@/lib/captain/budget/budget-draft-from-actuals-persist-shared";
import {
  BUDGET_DRAFT_DEFAULT_OPTIONS,
  type BudgetDraftExtrapolationMethod,
  type BudgetDraftFromActualsMergeMode,
  type BudgetDraftScopeMode,
  budgetDraftYearOptions,
  buildBudgetDraftFromActualsPlan,
  countBudgetPlannedInYear,
  formatBudgetDraftFromActualsSummary,
  isBudgetDraftNextYear,
  summarizeBudgetDraftFromActualsTotals,
} from "@/lib/captain/budget/budget-draft-from-actuals-shared";
import { fetchBudgetEntriesClient } from "@/lib/captain/budget/budget-entries-client-shared";
import {
  type BudgetEntryRow,
  monthLabel,
} from "@/lib/captain/budget/budget-shared";
import { listHouseholdContractsClient } from "@/lib/captain/contracts/contracts-api-client";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";
import { useCaptainContracts } from "@/providers/captain-contracts-provider";

const EMPTY_CADENCE_HINTS: BudgetDraftCadenceHint[] = [];

type BudgetDraftFromActualsPanelProps = {
  year: number;
  onYearChange: (year: number) => void;
  rows: BudgetEntryRow[];
  currentYear: number;
  currentMonth: number;
  onApplied: (entries: BudgetEntryRow[]) => void;
  onRequestClearYear?: (year: number) => void;
  /** When true, renders without outer card chrome (for sheet). */
  embedded?: boolean;
  onAppliedSuccess?: () => void;
};

export function BudgetDraftFromActualsPanel({
  year,
  onYearChange,
  rows,
  currentYear,
  currentMonth,
  onApplied,
  onRequestClearYear,
  embedded = false,
  onAppliedSuccess,
}: BudgetDraftFromActualsPanelProps) {
  const copy = useBudgetCopy();
  const d = copy.draftFromActuals;
  const { money, signed } = useFormatBaseMoney();
  const formatLocale = useFormatLocale();
  const yearChoices = budgetDraftYearOptions(currentYear);
  const nextYear = isBudgetDraftNextYear(year, currentYear);
  const { contractsEnabled } = useCaptainContracts();
  const person = useSearchParams().get("person");
  const { data: cadenceHintRows } = useQuery({
    queryKey: ["budget-draft-cadence-hints", person],
    enabled: contractsEnabled,
    queryFn: async () => {
      const rows = await listHouseholdContractsClient(person);
      return budgetDraftCadenceHintsFromRows(rows);
    },
    staleTime: 30_000,
  });
  const cadenceHints = contractsEnabled
    ? (cadenceHintRows ?? EMPTY_CADENCE_HINTS)
    : EMPTY_CADENCE_HINTS;

  const [scopeMode, setScopeMode] = useState<BudgetDraftScopeMode>(
    BUDGET_DRAFT_DEFAULT_OPTIONS.scopeMode,
  );
  const [extrapolationMethod, setExtrapolationMethod] =
    useState<BudgetDraftExtrapolationMethod>(
      BUDGET_DRAFT_DEFAULT_OPTIONS.extrapolationMethod,
    );
  const [mergeMode, setMergeMode] = useState<BudgetDraftFromActualsMergeMode>(
    BUDGET_DRAFT_DEFAULT_OPTIONS.mergeMode,
  );
  const [includeExpenses, setIncludeExpenses] = useState(true);
  const [includeIncome, setIncludeIncome] = useState(true);
  const [excludeAccountTransfers, setExcludeAccountTransfers] = useState(true);
  const [excludeCurrentMonth, setExcludeCurrentMonth] = useState(true);
  const [applying, setApplying] = useState(false);

  const effectiveScope: BudgetDraftScopeMode = nextYear
    ? "full_year"
    : scopeMode;

  const draftPlan = useMemo(
    () =>
      buildBudgetDraftFromActualsPlan(rows, year, {
        scopeMode: effectiveScope,
        extrapolationMethod,
        mergeMode,
        includeExpenses,
        includeIncome,
        excludeAccountTransfers,
        excludeCurrentMonth,
        currentYear,
        currentMonth,
        cadenceHints,
      }),
    [
      rows,
      year,
      effectiveScope,
      extrapolationMethod,
      mergeMode,
      includeExpenses,
      includeIncome,
      excludeAccountTransfers,
      excludeCurrentMonth,
      currentYear,
      currentMonth,
      cadenceHints,
    ],
  );

  const draftSummary = formatBudgetDraftFromActualsSummary(draftPlan);
  const draftTotals = useMemo(
    () => summarizeBudgetDraftFromActualsTotals(draftPlan),
    [draftPlan],
  );
  const showExtrapolation = effectiveScope === "full_year";
  const hasDraftLines =
    draftPlan.stats.actualLineCount + draftPlan.stats.projectedLineCount > 0;
  const heroMonthsLabel =
    effectiveScope === "full_year"
      ? d.preview.fullYearMonths(draftPlan.stats.categoryLineCount)
      : d.preview.loggedMonths(
          draftPlan.stats.seededMonthCount,
          draftPlan.stats.categoryLineCount,
        );
  const activeOptionCount =
    Number(includeExpenses) +
    Number(includeIncome) +
    Number(excludeAccountTransfers) +
    (showExtrapolation ? Number(excludeCurrentMonth) : 0);
  const totalOptionCount = showExtrapolation ? 4 : 3;
  const basis = useMemo(
    () =>
      budgetDraftBasis(
        rows,
        { year: currentYear, month: currentMonth },
        !excludeCurrentMonth,
      ),
    [rows, currentYear, currentMonth, excludeCurrentMonth],
  );
  const plannedInYear = useMemo(
    () => countBudgetPlannedInYear(rows, year),
    [rows, year],
  );

  async function applyDraft() {
    if (draftPlan.lines.length === 0) {
      toast.message(d.toast.nothingTitle, {
        description: d.toast.nothingDescription,
      });
      return;
    }

    await withBusy(setApplying, async () => {
      try {
        const outcome = await persistBudgetDraftFromActuals(draftPlan);
        if (outcome.rows) {
          onApplied(outcome.rows);
        } else {
          onApplied(await fetchBudgetEntriesClient());
        }

        toast.success(d.toast.applied(outcome.created, outcome.updated), {
          description: outcome.summary,
        });
        onAppliedSuccess?.();
      } catch {
        toast.error(d.toast.applyFailed);
      }
    });
  }

  const content = (
    <>
      {!embedded ? (
        <div className="flex flex-wrap items-center gap-2">
          <h3
            id="budget-draft-actuals-heading"
            className="text-sm font-medium text-foreground"
          >
            {d.title(year)}
          </h3>
          <Badge
            variant="outline"
            className="ml-auto font-mono text-xs tabular-nums"
          >
            {draftSummary}
          </Badge>
        </div>
      ) : null}

      {/* North Star Live Hero Result at top */}
      {hasDraftLines ? (
        <div className="flex flex-col items-center gap-1.5 pt-1 pb-2 text-center">
          <p
            className={cn(
              "font-mono text-3xl font-semibold tabular-nums tracking-tight sm:text-4xl",
              draftTotals.netTotal < 0
                ? "text-[var(--captain-crimson)]"
                : "text-foreground",
            )}
          >
            <FormattedAmount
              text={signed(draftTotals.netTotal)}
              className="font-mono"
              zero="figure"
            />
          </p>
          <p className="text-xs text-muted-foreground">
            {d.preview.plannedIncome}{" "}
            <span className="font-mono font-medium text-[var(--captain-gold)]">
              <FormattedAmount
                text={money(draftTotals.incomePlanned)}
                announce={false}
              />
            </span>
            {" · "}
            {d.preview.plannedSpending}{" "}
            <span className="font-mono font-medium text-foreground">
              <FormattedAmount
                text={money(draftTotals.expensePlanned)}
                announce={false}
              />
            </span>
          </p>
          <span className="mt-0.5 rounded-full bg-muted/45 px-3 py-1 text-xs font-medium text-muted-foreground">
            {d.preview.netPlanTotal(heroMonthsLabel)}
          </span>
        </div>
      ) : null}

      <BudgetDraftBasisNote basis={basis} />

      {/* Unified North Star Grouped Card (Phone) / Edge-to-Edge Hairlines (Desktop) */}
      <div className="divide-y divide-border/50 overflow-hidden rounded-2xl border border-border/70 bg-card/70 md:rounded-none md:border-x-0 md:border-t md:border-b-0 md:bg-transparent">
        <div
          className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 md:px-0"
          data-testid="budget-draft-year"
        >
          <div className="min-w-0">
            <div className="text-xs font-medium text-muted-foreground">
              {d.yearLabel}
            </div>
            <p className="captain-type-meta text-muted-foreground/80">
              {nextYear ? d.nextYearScopeHint : d.yearThisYear}
            </p>
          </div>
          <SegmentedControl
            size="compact"
            className="captain-segmented--calm shrink-0"
            options={yearChoices.map((choice) => ({
              value: String(choice),
              label: String(choice),
            }))}
            value={String(year)}
            onChange={(value) => {
              const nextYearValue = Number(value);
              onYearChange(nextYearValue);
              if (isBudgetDraftNextYear(nextYearValue, currentYear)) {
                setScopeMode("full_year");
              }
            }}
            aria-label={d.yearAria}
          />
        </div>

        {nextYear ? null : (
          <div className="space-y-1.5 px-4 py-3 md:px-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                {d.scopeLabel}
              </span>
              <SegmentedControl
                size="compact"
                className="captain-segmented--calm shrink-0"
                options={d.scopeOptions}
                value={scopeMode}
                onChange={setScopeMode}
                aria-label={d.scopeAria}
              />
            </div>
            <p className="captain-type-meta text-muted-foreground">
              {scopeMode === "full_year"
                ? d.scopeFullYearHint
                : d.scopeActualsOnlyHint}
            </p>
          </div>
        )}

        {showExtrapolation ? (
          <div className="space-y-2 px-4 py-3 md:px-0">
            <div className="text-xs font-medium text-muted-foreground">
              {d.emptyMonthsLabel}
            </div>
            <SegmentedControl
              size="compact"
              className="captain-segmented--calm w-full"
              options={d.extrapolationOptions}
              value={extrapolationMethod}
              onChange={setExtrapolationMethod}
              aria-label={d.projectionAria}
            />
            <p className="captain-type-meta text-muted-foreground">
              {d.extrapolationHint(extrapolationMethod)}
            </p>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 md:px-0">
          <span className="text-xs font-medium text-muted-foreground">
            {d.mergeLabel}
          </span>
          <SegmentedControl
            size="compact"
            className="captain-segmented--calm shrink-0"
            options={d.mergeOptions}
            value={mergeMode}
            onChange={setMergeMode}
            aria-label={d.mergeAria}
          />
        </div>
      </div>

      {/* Collapsible iOS Switch Options (defaults on 95% of time) */}
      <details className="group">
        <summary className="captain-touch captain-focus-ring flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 rounded-lg px-1 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground [&::-webkit-details-marker]:hidden">
          <span className="inline-flex items-center gap-1.5">
            <ChevronRight
              className="size-3.5 shrink-0 transition-transform group-open:rotate-90 motion-reduce:transition-none"
              aria-hidden
            />
            <span>
              {d.includeExpenses}, {d.includeIncome}, {d.skipTransfers}
            </span>
          </span>
          <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground/75">
            {activeOptionCount}/{totalOptionCount}
          </span>
        </summary>
        <div className="mt-2 divide-y divide-border/50 overflow-hidden rounded-2xl border border-border/70 bg-card/70 md:rounded-none md:border-x-0 md:border-t md:border-b-0 md:bg-transparent">
          {[
            {
              key: "expenses",
              label: d.includeExpenses,
              hint: d.includeExpensesHint,
              checked: includeExpenses,
              disabled: false,
              onChange: setIncludeExpenses,
            },
            {
              key: "income",
              label: d.includeIncome,
              hint: d.includeIncomeHint,
              checked: includeIncome,
              disabled: false,
              onChange: setIncludeIncome,
            },
            {
              key: "transfers",
              label: d.skipTransfers,
              hint: d.skipTransfersHint,
              checked: excludeAccountTransfers,
              disabled: !includeExpenses && !includeIncome,
              onChange: setExcludeAccountTransfers,
            },
            ...(showExtrapolation
              ? [
                  {
                    key: "currentMonth",
                    label: d.excludeCurrentMonth,
                    hint: d.excludeCurrentMonthHint(
                      monthLabel(currentMonth, formatLocale),
                    ),
                    checked: excludeCurrentMonth,
                    disabled: false,
                    onChange: setExcludeCurrentMonth,
                  },
                ]
              : []),
          ].map((opt) => (
            <label
              key={opt.key}
              className={cn(
                "flex cursor-pointer items-center justify-between gap-3 px-4 py-2.5 md:px-0",
                opt.disabled && "cursor-not-allowed opacity-50",
              )}
            >
              <span className="min-w-0">
                <span className="block text-sm font-medium text-foreground">
                  {opt.label}
                </span>
                <span className="block captain-type-meta text-muted-foreground">
                  {opt.hint}
                </span>
              </span>
              <span className="relative inline-flex shrink-0 items-center">
                <input
                  type="checkbox"
                  role="switch"
                  aria-checked={opt.checked}
                  className="peer sr-only"
                  checked={opt.checked}
                  disabled={opt.disabled}
                  onChange={(e) => opt.onChange(e.target.checked)}
                />
                <span
                  aria-hidden
                  className={cn(
                    "h-6 w-10 rounded-full p-0.5 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--captain-gold)]/50",
                    opt.checked
                      ? "bg-[var(--captain-gold)]"
                      : "bg-muted-foreground/25",
                  )}
                >
                  <span
                    className={cn(
                      "block size-5 rounded-full bg-white shadow-xs transition-transform",
                      opt.checked ? "translate-x-4" : "translate-x-0",
                    )}
                  />
                </span>
              </span>
            </label>
          ))}
        </div>
      </details>

      {(draftPlan.skippedOneTimeProjectionCount > 0 ||
        draftPlan.excludedTransferCount > 0) && (
        <p className="captain-type-meta text-muted-foreground">
          {draftPlan.excludedTransferCount > 0
            ? d.transfersSkipped(draftPlan.excludedTransferCount)
            : null}
          {draftPlan.skippedOneTimeProjectionCount > 0
            ? d.oneOffsBlank(draftPlan.skippedOneTimeProjectionCount)
            : null}
        </p>
      )}

      <BudgetDraftFromActualsPreview
        year={year}
        plan={draftPlan}
        scopeMode={scopeMode}
        hideSummary
      />

      <div
        className={cn(
          "flex flex-col gap-2",
          embedded
            ? "sticky bottom-0 border-t border-border/40 bg-card/95 pt-3 backdrop-blur-sm"
            : "border-t border-border/40 pt-3",
        )}
      >
        <Button
          variant="gold"
          size="sm"
          className="h-11 w-full gap-2 captain-bg-gold captain-bg-gold-hover captain-text-on-gold"
          disabled={applying || draftPlan.lines.length === 0}
          onClick={() => void applyDraft()}
        >
          {applying ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : (
            <Sparkles className="size-4" aria-hidden />
          )}
          {d.applyToForecast}
        </Button>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="captain-type-meta text-muted-foreground">
            <ClipboardList className="mr-1 inline size-3.5 align-text-bottom" />
            {d.applyFooter}
          </p>
          {onRequestClearYear && plannedInYear > 0 ? (
            <button
              type="button"
              className="captain-touch captain-focus-ring captain-type-meta inline-flex min-h-11 shrink-0 items-center rounded-sm text-muted-foreground underline-offset-2 hover:text-destructive hover:underline md:min-h-0"
              data-testid="budget-draft-clear-year"
              onClick={() => onRequestClearYear(year)}
            >
              {d.clearYear(year)}
            </button>
          ) : null}
        </div>
      </div>
    </>
  );

  if (embedded) {
    return <div className="space-y-4">{content}</div>;
  }

  return (
    <section
      aria-labelledby="budget-draft-actuals-heading"
      className="space-y-4 rounded-xl border border-[var(--captain-gold)]/25 bg-gradient-to-b from-card/40 to-card/15 px-4 py-4"
    >
      {content}
    </section>
  );
}

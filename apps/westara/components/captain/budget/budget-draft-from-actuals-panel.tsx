"use client";

import { useQuery } from "@tanstack/react-query";
import { ClipboardList, Loader2, Sparkles } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { BudgetDraftFromActualsPreview } from "@/components/captain/budget/budget-draft-from-actuals-preview";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useFormatLocale } from "@/hooks/use-format-locale";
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
  countBudgetActualsInYear,
  countBudgetPlannedInYear,
  formatBudgetDraftFromActualsSummary,
  isBudgetDraftNextYear,
  resolveBudgetDraftSourceYear,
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
  const formatLocale = useFormatLocale();
  const yearChoices = budgetDraftYearOptions(currentYear);
  const sourceYear = resolveBudgetDraftSourceYear(year, currentYear);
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
  const [excludeCurrentMonth, setExcludeCurrentMonth] = useState(
    sourceYear === currentYear,
  );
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
        excludeCurrentMonth: excludeCurrentMonth && sourceYear === currentYear,
        currentYear,
        currentMonth,
        sourceYear,
        cadenceHints,
      }),
    [
      rows,
      year,
      sourceYear,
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
  const showExtrapolation = effectiveScope === "full_year";
  const actualsInSourceYear = useMemo(
    () => countBudgetActualsInYear(rows, sourceYear),
    [rows, sourceYear],
  );
  const plannedInYear = useMemo(
    () => countBudgetPlannedInYear(rows, year),
    [rows, year],
  );
  const showExcludeCurrentMonth =
    showExtrapolation && sourceYear === currentYear && actualsInSourceYear > 0;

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

      <div className="grid gap-3 lg:grid-cols-1">
        <div className="space-y-1.5" data-testid="budget-draft-year">
          <Label className="text-xs text-muted-foreground">{d.yearLabel}</Label>
          <SegmentedControl
            className="captain-segmented--calm"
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
          <p className="captain-type-meta text-muted-foreground">
            {nextYear ? d.nextYearScopeHint : d.yearThisYear}
          </p>
        </div>

        {nextYear ? null : (
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">
              {d.scopeLabel}
            </Label>
            <SegmentedControl
              className="captain-segmented--calm"
              options={d.scopeOptions}
              value={scopeMode}
              onChange={setScopeMode}
              aria-label={d.scopeAria}
            />
            <p className="captain-type-meta text-muted-foreground">
              {scopeMode === "full_year"
                ? d.scopeFullYearHint
                : d.scopeActualsOnlyHint}
            </p>
          </div>
        )}

        {showExtrapolation ? (
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">
              {d.emptyMonthsLabel}
            </Label>
            <SegmentedControl
              className="captain-segmented--calm"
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
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs text-muted-foreground">{d.mergeLabel}</Label>
        <SegmentedControl
          className="captain-segmented--calm"
          options={d.mergeOptions}
          value={mergeMode}
          onChange={setMergeMode}
          aria-label={d.mergeAria}
        />
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-border/50 bg-muted/10 px-3 py-2 text-xs">
          <input
            type="checkbox"
            className="mt-0.5 size-3.5 accent-[var(--captain-gold)]"
            checked={includeExpenses}
            onChange={(e) => setIncludeExpenses(e.target.checked)}
          />
          <span>
            <span className="font-medium text-foreground">
              {d.includeExpenses}
            </span>
            <span className="block text-muted-foreground">
              {d.includeExpensesHint}
            </span>
          </span>
        </label>
        <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-border/50 bg-muted/10 px-3 py-2 text-xs">
          <input
            type="checkbox"
            className="mt-0.5 size-3.5 accent-[var(--captain-gold)]"
            checked={includeIncome}
            onChange={(e) => setIncludeIncome(e.target.checked)}
          />
          <span>
            <span className="font-medium text-foreground">
              {d.includeIncome}
            </span>
            <span className="block text-muted-foreground">
              {d.includeIncomeHint}
            </span>
          </span>
        </label>
      </div>

      <div className="grid gap-2 sm:grid-cols-1">
        <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-border/50 bg-muted/10 px-3 py-2 text-xs">
          <input
            type="checkbox"
            className="mt-0.5 size-3.5 accent-[var(--captain-gold)]"
            checked={excludeAccountTransfers}
            onChange={(e) => setExcludeAccountTransfers(e.target.checked)}
            disabled={!includeExpenses && !includeIncome}
          />
          <span>
            <span className="font-medium text-foreground">
              {d.skipTransfers}
            </span>
            <span className="block text-muted-foreground">
              {d.skipTransfersHint}
            </span>
          </span>
        </label>

        {showExcludeCurrentMonth ? (
          <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-border/50 bg-muted/10 px-3 py-2 text-xs">
            <input
              type="checkbox"
              className="mt-0.5 size-3.5 accent-[var(--captain-gold)]"
              checked={excludeCurrentMonth}
              onChange={(e) => setExcludeCurrentMonth(e.target.checked)}
            />
            <span>
              <span className="font-medium text-foreground">
                {d.excludeCurrentMonth}
              </span>
              <span className="block text-muted-foreground">
                {d.excludeCurrentMonthHint(
                  monthLabel(currentMonth, formatLocale),
                )}
              </span>
            </span>
          </label>
        ) : null}
      </div>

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
          className="h-10 w-full gap-2 captain-bg-gold captain-bg-gold-hover captain-text-on-gold sm:w-auto"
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
        <p className="captain-type-meta text-muted-foreground">
          <ClipboardList className="mr-1 inline size-3.5 align-text-bottom" />
          {d.applyFooter}
        </p>
        {onRequestClearYear && plannedInYear > 0 ? (
          <button
            type="button"
            className="captain-touch captain-focus-ring captain-type-meta inline-flex min-h-11 items-center rounded-sm text-left text-muted-foreground underline-offset-2 hover:text-destructive hover:underline md:min-h-0"
            data-testid="budget-draft-clear-year"
            onClick={() => onRequestClearYear(year)}
          >
            {d.clearYear(year)}
          </button>
        ) : null}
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

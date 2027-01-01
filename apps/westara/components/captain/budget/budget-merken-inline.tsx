"use client";

import { Check } from "lucide-react";
import {
  forwardRef,
  useEffect,
  useId,
  useImperativeHandle,
  useState,
} from "react";

import { useBudgetAutopilotCopy } from "@/hooks/use-budget-autopilot-copy";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import {
  type BudgetMerkenCommitResult,
  commitBudgetMerkenPlan,
} from "@/lib/captain/budget/budget-merken-commit-client";
import { planBudgetMerkenSave } from "@/lib/captain/budget/budget-merken-save-shared";
import { fetchBudgetRules } from "@/lib/captain/budget/budget-rules-client-shared";
import {
  type BudgetRuleRow,
  budgetRuleMatchPayee,
  budgetRulesPageHref,
  payeeContainsFromDescription,
  payeeContainsSuggestions,
  resolveBudgetMerkenCoverage,
} from "@/lib/captain/budget/budget-rules-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { cn } from "@/lib/utils";

export type BudgetMerkenInlineCommitInput = {
  payee: string;
  bankPayee?: string | null;
  category: string;
  flow: BudgetFlow;
  amount: number | null;
  periodYear?: number;
  periodMonth?: number;
};

export type BudgetMerkenInlineHandle = {
  /** Create or apply the draft. Does not write until the sheet calls this. */
  commit: (
    booking: BudgetMerkenInlineCommitInput,
  ) => Promise<BudgetMerkenCommitResult | null>;
};

type BudgetMerkenInlineProps = {
  payee: string;
  bankPayee?: string | null;
  category: string;
  flow: BudgetFlow;
  amount?: number | null;
  periodYear?: number;
  periodMonth?: number;
  className?: string;
};

const SCOPE_OPTIONS = ["booking", "month", "year"] as const;

function canApplyPeriod(year?: number, month?: number): boolean {
  return (
    year != null &&
    Number.isInteger(year) &&
    year >= 1990 &&
    year <= 2100 &&
    month != null &&
    Number.isInteger(month) &&
    month >= 1 &&
    month <= 12
  );
}

export const BudgetMerkenInline = forwardRef<
  BudgetMerkenInlineHandle,
  BudgetMerkenInlineProps
>(function BudgetMerkenInline(
  {
    payee,
    bankPayee,
    category,
    flow,
    amount,
    periodYear,
    periodMonth,
    className,
  },
  ref,
) {
  const budgetCopy = useBudgetCopy();
  const autopilotCopy = useBudgetAutopilotCopy();
  const scopeName = useId();
  const [rules, setRules] = useState<BudgetRuleRow[] | null>(null);
  const [remember, setRemember] = useState(false);
  const [scope, setScope] = useState<(typeof SCOPE_OPTIONS)[number]>("booking");
  const [patternChoice, setPatternChoice] = useState<{
    payee: string;
    pattern: string;
  } | null>(null);

  const matchPayee = budgetRuleMatchPayee({ payee, bankPayee });
  const suggested = payeeContainsFromDescription(matchPayee);
  const pattern =
    patternChoice && patternChoice.payee === matchPayee
      ? patternChoice.pattern
      : suggested;
  const suggestions = payeeContainsSuggestions(matchPayee);
  const coverage = resolveBudgetMerkenCoverage({
    rules: rules ?? [],
    payee: matchPayee,
    amount: amount ?? null,
    flow,
    category,
    candidatePattern: pattern,
  });
  const periodOk = canApplyPeriod(periodYear, periodMonth);
  const foreignExact =
    coverage.exactMatch != null &&
    (coverage.exactMatch.category !== category ||
      coverage.exactMatch.flow !== flow);
  const showChoices = coverage.coveringAgrees || remember;
  const showScope = showChoices && periodOk && !(remember && foreignExact);

  useEffect(() => {
    let cancelled = false;
    void fetchBudgetRules()
      .then((rows) => {
        if (!cancelled) setRules(rows);
      })
      .catch(() => {
        if (!cancelled) setRules([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      commit: async (booking) => {
        let ruleRows = rules;
        if (ruleRows == null) {
          try {
            ruleRows = await fetchBudgetRules();
            setRules(ruleRows);
          } catch {
            ruleRows = [];
          }
        }
        const bookingPayee = budgetRuleMatchPayee({
          payee: booking.payee,
          bankPayee: booking.bankPayee,
        });
        const bookingPattern =
          patternChoice && patternChoice.payee === bookingPayee
            ? patternChoice.pattern
            : payeeContainsFromDescription(bookingPayee);
        const live = resolveBudgetMerkenCoverage({
          rules: ruleRows,
          payee: bookingPayee,
          amount: booking.amount,
          flow: booking.flow,
          category: booking.category,
          candidatePattern: bookingPattern,
        });
        const plan = planBudgetMerkenSave({
          remember,
          scope,
          pattern: bookingPattern,
          category: booking.category,
          flow: booking.flow,
          coveringAgrees: live.coveringAgrees,
          covering: live.covering,
          exactMatch: live.exactMatch,
        });
        if (!plan.createPattern && !plan.applyScope && !plan.blockedDuplicate) {
          return null;
        }
        const result = await commitBudgetMerkenPlan({
          plan,
          category: booking.category,
          flow: booking.flow,
          periodYear: booking.periodYear,
          periodMonth: booking.periodMonth,
        });
        if (result.failed === "rule") {
          if (result.duplicateRuleId) {
            const existingId = result.duplicateRuleId;
            toast.message(autopilotCopy.duplicateExistsTitle, {
              description: autopilotCopy.duplicateExistsDescription,
              action: {
                label: autopilotCopy.duplicateExistsOpen,
                onClick: () => {
                  window.location.assign(
                    budgetRulesPageHref(existingId, {
                      focus: true,
                      edit: true,
                    }),
                  );
                },
              },
            });
            return result;
          }
          toast.error(autopilotCopy.toast.saveFailed);
          return result;
        }
        if (result.failed === "apply") {
          toast.error(autopilotCopy.toast.applyFailed);
          return result;
        }
        if (result.blockedDuplicate && live.exactMatch) {
          const warning = autopilotCopy.duplicateWarning([live.exactMatch]);
          if (warning) toast.message(warning);
          return result;
        }
        if (result.appliedCount > 0) {
          toast.success(
            result.appliedCount === 1
              ? autopilotCopy.toast.appliedOne
              : autopilotCopy.toast.appliedMany(result.appliedCount),
          );
          return result;
        }
        if (result.createdRuleId) {
          toast.success(autopilotCopy.toast.saved);
        }
        return result;
      },
    }),
    [autopilotCopy, patternChoice, remember, rules, scope],
  );

  if (suggested.trim().length < 2 || !category) return null;

  const formLabelClass =
    "budget-form-label text-xs font-medium tracking-normal normal-case";

  return (
    <div className={cn("flex w-full min-w-0 flex-col gap-3", className)}>
      {coverage.coveringAgrees && coverage.covering ? (
        <p className="m-0 inline-flex items-center gap-1.5 captain-type-meta text-muted-foreground">
          <Check className="size-3.5 shrink-0" aria-hidden />
          {autopilotCopy.saveButton.coveringSame(
            coverage.covering.payeeContains,
            budgetCopy.categoryLabel(coverage.covering.category),
          )}
        </p>
      ) : (
        <div className="flex flex-col gap-1.5">
          {coverage.covering ? (
            <p className="m-0 captain-type-meta text-muted-foreground">
              {autopilotCopy.saveButton.coveringOther(
                coverage.covering.payeeContains,
                budgetCopy.categoryLabel(coverage.covering.category),
              )}
            </p>
          ) : null}
          <button
            type="button"
            role="switch"
            aria-checked={remember}
            data-testid="budget-tx-merken"
            title={autopilotCopy.saveButton.hint}
            onClick={() => setRemember((prev) => !prev)}
            className="captain-touch captain-focus-ring flex min-h-11 w-full items-center justify-between gap-3 rounded-lg text-left"
          >
            <span className="min-w-0">
              <span className="block text-sm font-medium text-foreground">
                {autopilotCopy.saveButton.label}
              </span>
              <span className="block truncate text-xs text-muted-foreground">
                {autopilotCopy.saveButton.hint}
              </span>
            </span>
            <span
              aria-hidden
              className={cn(
                "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors",
                remember ? "bg-[var(--captain-gold)]" : "bg-muted",
              )}
            >
              <span
                className={cn(
                  "inline-block size-4.5 rounded-full bg-white shadow-xs transition-transform",
                  remember ? "translate-x-5.5" : "translate-x-1",
                )}
              />
            </span>
          </button>
        </div>
      )}

      {showChoices && !coverage.coveringAgrees ? (
        <div className="mt-2 space-y-2 border-t border-border/50 pt-2.5">
          <div className="flex items-center justify-between gap-3">
            <label
              htmlFor={`${scopeName}-pattern`}
              className="shrink-0 text-xs text-muted-foreground"
            >
              {autopilotCopy.form.payeeLabel}
            </label>
            <input
              id={`${scopeName}-pattern`}
              type="text"
              value={pattern}
              data-testid="budget-tx-merken-pattern"
              onChange={(event) =>
                setPatternChoice({
                  payee: matchPayee,
                  pattern: event.target.value,
                })
              }
              className="captain-focus-ring min-w-0 max-w-[11rem] flex-1 rounded-lg border border-[var(--captain-gold)]/45 bg-[var(--captain-gold)]/10 px-2.5 py-1 text-right text-xs font-medium text-[var(--captain-gold-dim)] dark:text-[var(--captain-gold)]"
            />
          </div>
          {suggestions.length > 1 ? (
            <fieldset className="budget-merken-confirm__chips m-0 flex flex-wrap justify-end gap-1 border-0 p-0">
              <legend className="sr-only">
                {autopilotCopy.form.suggestionsAria}
              </legend>
              {suggestions.map((suggestion) => {
                const active = pattern.trim().toLowerCase() === suggestion;
                return (
                  <button
                    key={suggestion}
                    type="button"
                    aria-pressed={active}
                    data-active={active ? "true" : "false"}
                    className="budget-merken-confirm__chip captain-type-meta"
                    onClick={() =>
                      setPatternChoice({
                        payee: matchPayee,
                        pattern: suggestion,
                      })
                    }
                  >
                    {suggestion}
                  </button>
                );
              })}
            </fieldset>
          ) : null}
        </div>
      ) : null}

      {remember && foreignExact && coverage.exactMatch ? (
        <p className="m-0 captain-type-meta text-muted-foreground">
          {autopilotCopy.saveButton.existingRule(
            coverage.exactMatch.payeeContains,
            budgetCopy.categoryLabel(coverage.exactMatch.category),
          )}
        </p>
      ) : null}

      {remember && !foreignExact && coverage.overlaps[0] ? (
        <p className="m-0 captain-type-meta text-muted-foreground">
          {autopilotCopy.saveButton.similarNew(
            budgetCopy.categoryLabel(category),
            coverage.overlaps[0].payeeContains,
          )}
        </p>
      ) : null}

      {showScope ? (
        <div className="budget-form-apply">
          <div className={formLabelClass}>
            {coverage.coveringAgrees
              ? autopilotCopy.saveButton.applyExistingLegend
              : autopilotCopy.saveButton.applyScopeLegend}
          </div>
          <div
            role="radiogroup"
            aria-label={
              coverage.coveringAgrees
                ? autopilotCopy.saveButton.applyExistingLegend
                : autopilotCopy.saveButton.applyScopeLegend
            }
            className="grid grid-cols-3 gap-1 rounded-xl bg-muted/50 p-1"
          >
            {SCOPE_OPTIONS.map((option) => {
              const checked = scope === option;
              const label =
                option === "booking"
                  ? autopilotCopy.saveButton.applyThisBooking
                  : option === "month"
                    ? autopilotCopy.saveButton.applyThisMonth
                    : autopilotCopy.saveButton.applyThisYear;
              const aria =
                option === "booking"
                  ? autopilotCopy.saveButton.applyThisBookingAria
                  : option === "month"
                    ? autopilotCopy.saveButton.applyThisMonthAria
                    : autopilotCopy.saveButton.applyThisYearAria;
              return (
                <label
                  key={option}
                  className={cn(
                    "flex min-h-8 cursor-pointer items-center justify-center rounded-lg px-2 text-center text-xs font-medium transition-colors",
                    checked
                      ? "bg-card text-foreground shadow-2xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <input
                    type="radio"
                    name={scopeName}
                    checked={checked}
                    aria-label={aria}
                    data-testid={`budget-tx-merken-scope-${option}`}
                    onChange={() => setScope(option)}
                    className="sr-only"
                  />
                  <span className="truncate">{label}</span>
                </label>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
});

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
          <label
            className="flex min-h-11 cursor-pointer items-center gap-2.5"
            title={autopilotCopy.saveButton.hint}
          >
            <input
              type="checkbox"
              className="size-4 shrink-0 rounded border-border accent-[var(--captain-gold)]"
              checked={remember}
              data-testid="budget-tx-merken"
              onChange={(event) => setRemember(event.target.checked)}
            />
            <span className="captain-type-meta text-foreground">
              {autopilotCopy.saveButton.label}
            </span>
          </label>
        </div>
      )}

      {showChoices && !coverage.coveringAgrees && suggestions.length > 0 ? (
        <div className="budget-merken-confirm__pattern mt-0">
          <p className={formLabelClass}>{autopilotCopy.form.payeeLabel}</p>
          <fieldset className="budget-merken-confirm__chips m-0 border-0 p-0">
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
                    setPatternChoice({ payee: matchPayee, pattern: suggestion })
                  }
                >
                  {suggestion}
                </button>
              );
            })}
          </fieldset>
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
            className="budget-form-apply__options"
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
                <label key={option} className="budget-form-apply__option">
                  <input
                    type="radio"
                    name={scopeName}
                    checked={checked}
                    aria-label={aria}
                    data-testid={`budget-tx-merken-scope-${option}`}
                    onChange={() => setScope(option)}
                    className="sr-only"
                  />
                  <span
                    aria-hidden
                    className={cn(
                      "flex size-4 shrink-0 items-center justify-center rounded-full border",
                      checked
                        ? "border-[var(--captain-gold)]"
                        : "border-border",
                    )}
                  >
                    {checked ? (
                      <span className="size-2 rounded-full bg-[var(--captain-gold)]" />
                    ) : null}
                  </span>
                  <span
                    className={cn(checked && "font-medium text-foreground")}
                  >
                    {label}
                  </span>
                </label>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
});

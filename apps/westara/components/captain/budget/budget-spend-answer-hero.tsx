"use client";

import type { ReactNode } from "react";

import { CaptainAnswerHero } from "@/components/captain/captain-answer-hero";
import {
  FormattedAmount,
  FormattedNumericText,
} from "@/components/ui/formatted-amount";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import type { BudgetMonthCashFlow } from "@/lib/captain/budget/budget-shared";
import {
  type SpendHeroPeriodProgress,
  spendHeroPlanReadout,
  spendHeroTodayMarkPct,
} from "@/lib/captain/budget/budget-spend-hero-shared";
import { formatPercentPoints } from "@/lib/captain/core/formatters";
import { cn } from "@/lib/utils";

type BudgetSpendAnswerHeroProps = {
  cashFlow: BudgetMonthCashFlow;
  /** Null when the loaded page is not the whole period. */
  bookingCount: number | null;
  /** Running month (or year) only: leads with spending so far, adds a today tick. */
  periodProgress?: SpendHeroPeriodProgress | null;
  /** Band at the bottom of the card (the 12-month strip). */
  footer?: ReactNode;
};

/** The hero's answer: what it leads with and its plan readout. */
function useSpendHeroAnswer(
  cashFlow: BudgetMonthCashFlow,
  periodProgress: SpendHeroPeriodProgress | null,
) {
  const spend = useBudgetCopy().spendPage;
  const { signed, money, formatLocale } = useFormatBaseMoney();
  const readout = spendHeroPlanReadout(
    cashFlow.expensePlanned,
    cashFlow.expenseActual,
    cashFlow.expenseSpentPct,
  );
  const meter = readout?.meter ?? null;
  const percentLabel =
    readout == null ? "" : formatPercentPoints(readout.spentPct, formatLocale);
  // A running period with a plan leads with what can still change: the
  // spending against the plan. A finished one leads with the result.
  const leadSpend = periodProgress != null && meter != null;
  const label = leadSpend
    ? spend.heroSpentSoFar
    : periodProgress
      ? spend.kpiNetLabelSoFar
      : spend.kpiNetLabel;
  return {
    spend,
    signed,
    money,
    formatLocale,
    meter,
    overAmount: readout?.overAmount ?? null,
    remaining: readout?.remaining ?? null,
    percentLabel,
    leadSpend,
    label,
    valueText: leadSpend
      ? money(cashFlow.expenseActual)
      : signed(cashFlow.netActual),
  };
}

/**
 * One-line answer for the pinned period bar, shown once the hero has
 * scrolled away so the figure stays in sight while reading the categories.
 */
export function BudgetSpendHeroSummary({
  cashFlow,
  periodProgress = null,
}: {
  cashFlow: BudgetMonthCashFlow;
  periodProgress?: SpendHeroPeriodProgress | null;
}) {
  const {
    spend,
    money,
    overAmount,
    percentLabel,
    leadSpend,
    label,
    valueText,
  } = useSpendHeroAnswer(cashFlow, periodProgress);
  const detail = leadSpend
    ? overAmount == null
      ? spend.heroPlanAria(percentLabel)
      : spend.heroPlanOverAria(percentLabel, money(overAmount))
    : spend.heroMetaSpent(money(cashFlow.expenseActual));
  return (
    <p
      className="budget-spend-period-strip__summary"
      data-budget-spend-pinned-summary=""
    >
      <span className="budget-spend-period-strip__summary-label">{label}</span>{" "}
      <FormattedAmount text={valueText} zero="figure" />
      <span className="budget-spend-period-strip__summary-detail">
        {" · "}
        <FormattedNumericText text={detail} zero="figure" />
      </span>
    </p>
  );
}

export function BudgetSpendAnswerHero({
  cashFlow,
  bookingCount,
  periodProgress = null,
  footer = null,
}: BudgetSpendAnswerHeroProps) {
  const {
    spend,
    signed,
    money,
    formatLocale,
    meter,
    overAmount,
    remaining,
    percentLabel,
    leadSpend,
    label,
    valueText,
  } = useSpendHeroAnswer(cashFlow, periodProgress);

  const todayPct =
    meter != null && periodProgress != null
      ? spendHeroTodayMarkPct(periodProgress.elapsedPct, meter)
      : null;
  const todayTitle =
    periodProgress == null
      ? undefined
      : spend.heroPlanToday(
          formatPercentPoints(periodProgress.elapsedPct, formatLocale),
        );
  const meterLabel =
    periodProgress == null
      ? spend.heroPlanLabel
      : `${spend.heroPlanLabel} · ${spend.heroPlanDay(periodProgress.day, periodProgress.days)}`;

  const net = cashFlow.netActual;
  const meta = [
    spend.heroMetaIncome(money(cashFlow.incomeActual)),
    leadSpend
      ? spend.heroMetaResult(signed(net))
      : spend.heroMetaSpent(money(cashFlow.expenseActual)),
  ]
    .filter((part): part is string => Boolean(part))
    .join(" · ");
  const metaBookings =
    bookingCount == null ? null : spend.heroBookings(bookingCount);
  const tone = leadSpend
    ? cashFlow.expenseActual === 0
      ? "zero"
      : "neutral"
    : net < 0
      ? "negative"
      : net === 0
        ? "zero"
        : "neutral";

  return (
    <CaptainAnswerHero
      testId="spend-answer-hero"
      calmOnPhone
      label={label}
      tone={tone}
      metaTone="read"
      meta={
        <span className="inline-flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span>
            <FormattedNumericText text={meta} zero="figure" />
          </span>
          {metaBookings ? (
            <>
              <span
                className="hidden text-muted-foreground/50 md:inline"
                aria-hidden
              >
                ·
              </span>
              <span className="hidden whitespace-nowrap text-muted-foreground/80 md:inline">
                <FormattedNumericText text={metaBookings} zero="figure" />
              </span>
            </>
          ) : null}
        </span>
      }
      value={<FormattedAmount text={valueText} surface="hero" zero="figure" />}
      footer={footer}
      meter={
        meter == null
          ? null
          : {
              label: meterLabel,
              todayPct,
              todayTitle,
              percentLabel,
              planPct: meter.planPct,
              overPct: meter.overPct,
              ariaLabel: [
                overAmount == null
                  ? spend.heroPlanAria(percentLabel)
                  : spend.heroPlanOverAria(percentLabel, money(overAmount)),
                todayTitle,
              ]
                .filter(Boolean)
                .join(". "),
              leading: (
                <>
                  {leadSpend ? null : (
                    <FormattedAmount
                      text={money(cashFlow.expenseActual)}
                      zero="figure"
                      announce={false}
                    />
                  )}
                  {/* A phone drops the line above the bar, so the plan is
                      named here. */}
                  <span
                    className={cn(
                      "captain-answer-hero__of",
                      leadSpend && "hidden md:inline",
                    )}
                  >
                    {spend.heroPlanOfWord}
                  </span>
                  {leadSpend ? (
                    <span className="captain-answer-hero__of md:hidden">
                      {spend.monthStripKeyPlan}
                    </span>
                  ) : null}
                  <FormattedAmount
                    text={money(cashFlow.expensePlanned)}
                    zero="figure"
                    announce={false}
                  />
                </>
              ),
              trailing:
                overAmount != null
                  ? spend.heroPlanOver(money(overAmount))
                  : remaining == null
                    ? null
                    : spend.heroPlanLeft(money(remaining)),
            }
      }
    />
  );
}

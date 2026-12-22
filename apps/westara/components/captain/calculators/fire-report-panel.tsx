"use client";

import { useCallback, useId, useState } from "react";
import { useCalculatorDecimal } from "@/components/captain/calculators/calculator-format";
import { CalculatorFormulas } from "@/components/captain/calculators/calculator-formulas";
import {
  CALCULATOR_HERO_GRID_CLASS,
  CALCULATOR_RESULTS_CLASS,
  CalculatorDetailSection,
  type CalculatorFact,
  CalculatorFactList,
  CalculatorIssues,
} from "@/components/captain/calculators/calculator-results";
import {
  FireFeeDetails,
  FireReserveDetails,
} from "@/components/captain/calculators/fire-card-details";
import {
  type FireInputStrings,
  FireInputsSection,
  type FireInputsState,
  type FireWealthBasis,
} from "@/components/captain/calculators/fire-report-inputs";
import { KpiCard } from "@/components/captain/kpi-card";
import {
  type FireReportCopy,
  useFireReportCopy,
} from "@/hooks/use-fire-report-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { FIRE_FORMULAS } from "@/lib/captain/calculators/calculator-formulas-shared";
import {
  parseCalculatorAmount,
  parseCalculatorNumber,
} from "@/lib/captain/calculators/calculator-input-shared";
import {
  computeFire,
  FIRE_MAX_YEARS,
  type FireReportData,
  type FireResult,
  fireFeeSharePct,
  fireReserveMonths,
} from "@/lib/captain/calculators/fire-shared";
import { formatDate, formatPercentPoints } from "@/lib/captain/core/formatters";
import { REPORTS_KPI_CARD_CLASS } from "@/lib/captain/reports/reports-ui-shared";

type FireReportPanelProps = {
  data: FireReportData;
};

type Money = (value: number, precise?: boolean) => string;
type Decimal = (value: number) => string;

function wholeAmountString(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return "";
  return String(Math.max(0, Math.round(value)));
}

/** Budget averages turned into the two prefill values. */
function bookPrefill(spend: FireReportData["spend"]) {
  const { avgMonthlyExpense: expense, avgMonthlyIncome: income } = spend;
  return {
    annualSpend: expense != null ? expense * 12 : null,
    monthlySaving:
      expense != null && income != null ? Math.max(0, income - expense) : null,
  };
}

/** Input state, starting wealth and the computed illustration. */
function useFireInputs(data: FireReportData) {
  const prefill = bookPrefill(data.spend);
  const [basis, setBasis] = useState<FireWealthBasis>("liquid");
  const [values, setValues] = useState<FireInputStrings>(() => ({
    annualSpend: wholeAmountString(prefill.annualSpend),
    monthlySaving: wholeAmountString(prefill.monthlySaving),
    withdrawalRate: "",
    realReturn: "",
    targetYears: "",
  }));
  const set = useCallback(
    (key: keyof FireInputStrings, value: string) =>
      setValues((prev) => ({ ...prev, [key]: value })),
    [],
  );

  const showSachwerte = data.sachwerteNet !== 0;
  const withSachwerte = basis === "withSachwerte" && showSachwerte;
  const wealth = data.liquidWealth + (withSachwerte ? data.sachwerteNet : 0);
  const targetYears = parseCalculatorNumber(values.targetYears);

  const result = computeFire({
    wealth,
    annualSpend: parseCalculatorAmount(values.annualSpend),
    monthlySaving: parseCalculatorAmount(values.monthlySaving),
    withdrawalRatePct: parseCalculatorNumber(values.withdrawalRate),
    realReturnPct: parseCalculatorNumber(values.realReturn),
    targetYears,
  });

  const fillFrom = (key: keyof FireInputStrings, amount: number | null) =>
    amount != null ? () => set(key, wholeAmountString(amount)) : null;

  const state: FireInputsState = { values, set, basis, setBasis };
  return {
    state,
    prefill,
    showSachwerte,
    wealth,
    targetYears,
    result,
    onFillSpend: fillFrom("annualSpend", prefill.annualSpend),
    onFillSaving: fillFrom("monthlySaving", prefill.monthlySaving),
  };
}

export function FireReportPanel({ data }: FireReportPanelProps) {
  const copy = useFireReportCopy();
  const { money, currency, formatLocale } = useFormatBaseMoney();
  const oneDecimal = useCalculatorDecimal(formatLocale, 1);
  const ids = useId();
  const fire = useFireInputs(data);

  const avgExpense = data.spend.avgMonthlyExpense;
  const spendHint =
    avgExpense != null
      ? copy.inputs.annualSpendHint(data.spend.months, money(avgExpense, false))
      : copy.inputs.annualSpendNoData;
  const savingHint =
    fire.prefill.monthlySaving != null
      ? copy.inputs.monthlySavingHint(money(fire.prefill.monthlySaving, false))
      : null;

  return (
    <div className="space-y-6" data-testid="fire-report">
      <p className="captain-type-meta max-w-prose text-muted-foreground">
        {copy.intro}
      </p>

      {data.wealthIncomplete ? (
        <p
          role="status"
          className="captain-type-meta text-amber-800 dark:text-amber-300"
          data-testid="fire-wealth-incomplete"
        >
          {copy.incomplete}
        </p>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <FireInputsSection
          idPrefix={ids}
          copy={copy}
          currency={currency}
          state={fire.state}
          showSachwerte={fire.showSachwerte}
          wealthLabel={money(fire.wealth, false)}
          spendHint={spendHint}
          savingHint={savingHint}
          onFillSpend={fire.onFillSpend}
          onFillSaving={fire.onFillSaving}
        />
        <FireResultsSection
          idPrefix={ids}
          copy={copy}
          result={fire.result}
          targetYears={fire.targetYears}
          money={money}
          oneDecimal={oneDecimal}
        />
      </div>

      <CalculatorDetailSection title={copy.cards.title}>
        <FireBookCards
          data={data}
          copy={copy}
          money={money}
          oneDecimal={oneDecimal}
          formatLocale={formatLocale}
        />
      </CalculatorDetailSection>

      <CalculatorFormulas
        title={copy.formulasTitle}
        formulas={[
          {
            id: "target",
            label: copy.results.target,
            math: FIRE_FORMULAS.target,
          },
          { id: "gap", label: copy.results.gap, math: FIRE_FORMULAS.gap },
          { id: "years", label: copy.results.years, math: FIRE_FORMULAS.years },
          {
            id: "saving",
            label: copy.inputs.monthlySaving,
            math: FIRE_FORMULAS.saving,
          },
        ]}
        legend={copy.formulasLegend}
        testId="fire-formulas"
      />
      <p
        className="captain-type-meta text-muted-foreground"
        data-testid="fire-disclaimer"
      >
        {copy.disclaimer}
      </p>
    </div>
  );
}

function yearsLabel(
  result: Extract<FireResult, { kind: "ok" }>,
  copy: FireReportCopy,
  oneDecimal: Decimal,
): string {
  if (result.reached) return copy.results.reached;
  if (result.years != null) {
    return copy.results.yearsValue(oneDecimal(result.years));
  }
  if (result.beyondMaxYears) return copy.results.beyond(FIRE_MAX_YEARS);
  return copy.results.never;
}

function FireResultsSection({
  idPrefix,
  copy,
  result,
  targetYears,
  money,
  oneDecimal,
}: {
  idPrefix: string;
  copy: FireReportCopy;
  result: FireResult;
  targetYears: number | null;
  money: Money;
  oneDecimal: Decimal;
}) {
  return (
    <section
      aria-labelledby={`${idPrefix}-results`}
      className={CALCULATOR_RESULTS_CLASS}
    >
      <h2 id={`${idPrefix}-results`} className="bridge-section-label">
        {copy.resultsTitle}
      </h2>
      {/* One short line per change, not every result card on each keystroke. */}
      <p className="sr-only" aria-live="polite">
        {result.kind === "incomplete"
          ? copy.issue(result.issues[0] ?? "spend_missing")
          : `${copy.results.years}: ${yearsLabel(result, copy, oneDecimal)}`}
      </p>
      {result.kind === "incomplete" ? (
        <CalculatorIssues
          issues={result.issues.map((issue) => copy.issue(issue))}
          testId="fire-issues"
        />
      ) : (
        <FireFigures
          copy={copy}
          result={result}
          targetYears={targetYears}
          money={money}
          oneDecimal={oneDecimal}
        />
      )}
    </section>
  );
}

/** When you could stop leads; the target sits beside it, the rest below. */
function FireFigures({
  copy,
  result,
  targetYears,
  money,
  oneDecimal,
}: {
  copy: FireReportCopy;
  result: Extract<FireResult, { kind: "ok" }>;
  targetYears: number | null;
  money: Money;
  oneDecimal: Decimal;
}) {
  const facts: CalculatorFact[] = [
    {
      id: "gap",
      label: copy.results.gap,
      value: money(result.gap, false),
      hint: copy.results.gapHint,
    },
  ];
  if (result.monthlyNeeded != null && targetYears != null) {
    facts.push({
      id: "monthly-needed",
      label: copy.results.monthlyNeeded(oneDecimal(targetYears)),
      value: money(result.monthlyNeeded, false),
      hint: copy.results.monthlyNeededHint,
    });
  }
  return (
    <>
      <div className={CALCULATOR_HERO_GRID_CLASS}>
        <KpiCard
          label={copy.results.years}
          value={yearsLabel(result, copy, oneDecimal)}
          hint={copy.results.yearsHint}
          accent
          className={REPORTS_KPI_CARD_CLASS}
        />
        <KpiCard
          label={copy.results.target}
          value={money(result.targetWealth, false)}
          hint={copy.results.targetHint}
          className={REPORTS_KPI_CARD_CLASS}
        />
      </div>
      <CalculatorFactList facts={facts} testId="fire-facts" />
    </>
  );
}

/** Notgroschen and 12-month fees, straight from the book. */
function FireBookCards({
  data,
  copy,
  money,
  oneDecimal,
  formatLocale,
}: {
  data: FireReportData;
  copy: FireReportCopy;
  money: Money;
  oneDecimal: Decimal;
  formatLocale: string;
}) {
  const reserveMonths = fireReserveMonths(
    data.cash,
    data.spend.avgMonthlyExpense,
  );
  const feePct = fireFeeSharePct(data.fees12m, data.investedValue);
  const feesFrom = formatDate(data.feesFrom, formatLocale);
  const feesHint =
    feePct != null
      ? copy.cards.feesHint(
          formatPercentPoints(feePct, formatLocale, 2),
          feesFrom,
        )
      : copy.cards.feesHintNoInvested(feesFrom);

  return (
    // Equal heights while closed; open details grow only their own card.
    <div className="grid gap-3 sm:grid-cols-2 has-[details[open]]:items-start">
      <KpiCard
        label={copy.cards.reserve}
        value={
          reserveMonths != null
            ? copy.cards.reserveValue(oneDecimal(reserveMonths))
            : "—"
        }
        hint={
          reserveMonths != null
            ? copy.cards.reserveHint
            : copy.cards.reserveNoData
        }
        footer={
          data.cash > 0 || data.spend.avgMonthlyExpense != null ? (
            <FireReserveDetails
              cash={data.cash}
              avgMonthlyExpense={data.spend.avgMonthlyExpense}
              spendMonths={data.spend.months}
              split={data.cashBreakdown}
              copy={copy.cards}
              money={money}
            />
          ) : undefined
        }
        className={`${REPORTS_KPI_CARD_CLASS} h-auto`}
      />
      <KpiCard
        label={copy.cards.fees}
        value={money(data.fees12m, false)}
        hint={feesHint}
        footer={
          data.fees12m > 0 ? (
            <FireFeeDetails
              breakdown={data.feeBreakdown}
              feesFrom={data.feesFrom}
              feesTo={data.feesTo}
              copy={copy.cards}
              money={money}
            />
          ) : undefined
        }
        className={`${REPORTS_KPI_CARD_CLASS} h-auto`}
      />
    </div>
  );
}

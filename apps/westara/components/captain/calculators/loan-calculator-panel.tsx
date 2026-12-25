"use client";

import dynamic from "next/dynamic";
import { useCallback, useId, useState } from "react";
import {
  CalculatorInputsSection,
  CalculatorMoneyField,
  CalculatorNumberField,
} from "@/components/captain/calculators/calculator-fields";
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
import { CalculatorTable } from "@/components/captain/calculators/calculator-table";
import { KpiCard } from "@/components/captain/kpi-card";
import {
  SegmentedControl,
  type SegmentedOption,
} from "@/components/ui/segmented-control";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import {
  type LoanCalculatorCopy,
  useLoanCalculatorCopy,
} from "@/hooks/use-loan-calculator-copy";
import { LOAN_FORMULAS } from "@/lib/captain/calculators/calculator-formulas-shared";
import {
  parseCalculatorAmount,
  parseCalculatorNumber,
} from "@/lib/captain/calculators/calculator-input-shared";
import {
  computeLoan,
  type LoanMode,
  type LoanResult,
} from "@/lib/captain/calculators/loan-shared";
import { REPORTS_KPI_CARD_CLASS } from "@/lib/captain/reports/reports-ui-shared";

const LoanYearChart = dynamic(
  () =>
    import("@/components/captain/calculators/loan-year-chart").then(
      (mod) => mod.LoanYearChart,
    ),
  { ssr: false },
);

type LoanInputStrings = {
  principal: string;
  rate: string;
  termYears: string;
  monthlyPayment: string;
  fixedYears: string;
};

type Money = (value: number, precise?: boolean) => string;
type Decimal = (value: number) => string;
type LoanOk = Extract<LoanResult, { kind: "ok" }>;

const EMPTY_INPUTS: LoanInputStrings = {
  principal: "",
  rate: "",
  termYears: "",
  monthlyPayment: "",
  fixedYears: "",
};

function useLoanInputs() {
  const [mode, setMode] = useState<LoanMode>("term");
  const [values, setValues] = useState<LoanInputStrings>(EMPTY_INPUTS);
  const set = useCallback(
    (key: keyof LoanInputStrings, value: string) =>
      setValues((prev) => ({ ...prev, [key]: value })),
    [],
  );
  const fixedYears = parseCalculatorNumber(values.fixedYears);
  const result = computeLoan({
    principal: parseCalculatorAmount(values.principal),
    ratePct: parseCalculatorNumber(values.rate),
    mode,
    termYears: parseCalculatorNumber(values.termYears),
    monthlyPayment: parseCalculatorAmount(values.monthlyPayment),
    fixedYears,
  });
  return { mode, setMode, values, set, fixedYears, result };
}

export function LoanCalculatorPanel() {
  const copy = useLoanCalculatorCopy();
  const { money, currency, formatLocale } = useFormatBaseMoney();
  const oneDecimal = useCalculatorDecimal(formatLocale, 1);
  const whole = useCalculatorDecimal(formatLocale, 0);
  const ids = useId();
  const loan = useLoanInputs();
  const { values, set } = loan;

  const modeOptions: SegmentedOption<LoanMode>[] = [
    { value: "term", label: copy.mode.term },
    { value: "payment", label: copy.mode.payment },
  ];

  return (
    <div className="space-y-6" data-testid="loan-calculator">
      <p className="captain-type-meta max-w-prose text-muted-foreground">
        {copy.intro}
      </p>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <CalculatorInputsSection id={`${ids}-inputs`} title={copy.inputsTitle}>
          <CalculatorMoneyField
            id={`${ids}-principal`}
            label={copy.inputs.principal}
            currency={currency}
            value={values.principal}
            onChange={(value) => set("principal", value)}
            hint={null}
            testId="loan-principal"
          />
          <CalculatorNumberField
            id={`${ids}-rate`}
            label={copy.inputs.rate}
            hint={copy.inputs.rateHint}
            help={copy.help.rate}
            value={values.rate}
            onChange={(value) => set("rate", value)}
            unit="%"
            maxFractionDigits={3}
            testId="loan-rate"
          />
          <SegmentedControl
            options={modeOptions}
            value={loan.mode}
            onChange={loan.setMode}
            aria-label={copy.mode.aria}
          />
          {loan.mode === "term" ? (
            <CalculatorNumberField
              id={`${ids}-term`}
              label={copy.inputs.termYears}
              hint={copy.inputs.termYearsHint}
              value={values.termYears}
              onChange={(value) => set("termYears", value)}
              maxFractionDigits={1}
              testId="loan-term-years"
            />
          ) : (
            <CalculatorMoneyField
              id={`${ids}-payment`}
              label={copy.inputs.monthlyPayment}
              currency={currency}
              value={values.monthlyPayment}
              onChange={(value) => set("monthlyPayment", value)}
              hint={copy.inputs.monthlyPaymentHint}
              testId="loan-monthly-payment"
            />
          )}
          <CalculatorNumberField
            id={`${ids}-fixed`}
            label={copy.inputs.fixedYears}
            hint={copy.inputs.fixedYearsHint}
            value={values.fixedYears}
            onChange={(value) => set("fixedYears", value)}
            maxFractionDigits={1}
            testId="loan-fixed-years"
          />
        </CalculatorInputsSection>

        <LoanResultsSection
          idPrefix={ids}
          copy={copy}
          mode={loan.mode}
          result={loan.result}
          fixedYears={loan.fixedYears}
          money={money}
          oneDecimal={oneDecimal}
          whole={whole}
        />
      </div>

      {loan.result.kind === "ok" ? (
        <LoanSchedule
          copy={copy}
          result={loan.result}
          fixedYears={loan.fixedYears}
          money={money}
          whole={whole}
        />
      ) : null}

      <CalculatorFormulas
        title={copy.formulasTitle}
        formulas={[
          {
            id: "payment",
            label: copy.results.payment,
            math: LOAN_FORMULAS.payment,
          },
          {
            id: "split",
            label: `${copy.table.interest} · ${copy.table.repayment}`,
            math: LOAN_FORMULAS.split,
          },
          {
            id: "duration",
            label: copy.results.duration,
            math: LOAN_FORMULAS.duration,
          },
        ]}
        legend={copy.formulasLegend}
        testId="loan-formulas"
      />
      <p
        className="captain-type-meta text-muted-foreground"
        data-testid="loan-disclaimer"
      >
        {copy.disclaimer}
      </p>
    </div>
  );
}

function LoanResultsSection({
  idPrefix,
  copy,
  mode,
  result,
  fixedYears,
  money,
  oneDecimal,
  whole,
}: {
  idPrefix: string;
  copy: LoanCalculatorCopy;
  mode: LoanMode;
  result: LoanResult;
  fixedYears: number | null;
  money: Money;
  oneDecimal: Decimal;
  whole: Decimal;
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
          ? copy.issue(result.issues[0] ?? "principal_missing")
          : mode === "payment"
            ? `${copy.results.duration}: ${copy.results.durationValue(oneDecimal(result.months / 12))}`
            : `${copy.results.payment}: ${money(result.monthlyPayment)}`}
      </p>
      {result.kind === "incomplete" ? (
        <CalculatorIssues
          issues={result.issues.map((issue) => copy.issue(issue))}
          testId="loan-issues"
        />
      ) : (
        <LoanFigures
          copy={copy}
          mode={mode}
          result={result}
          fixedYears={fixedYears}
          money={money}
          oneDecimal={oneDecimal}
          whole={whole}
        />
      )}
    </section>
  );
}

/**
 * Lead with the answer to the question asked: the payment for a given
 * term, or the duration for a given payment. Cost sits beside it.
 */
function LoanFigures({
  copy,
  mode,
  result,
  fixedYears,
  money,
  oneDecimal,
  whole,
}: {
  copy: LoanCalculatorCopy;
  mode: LoanMode;
  result: LoanOk;
  fixedYears: number | null;
  money: Money;
  oneDecimal: Decimal;
  whole: Decimal;
}) {
  const payment: CalculatorFact = {
    id: "payment",
    label: copy.results.payment,
    value: money(result.monthlyPayment),
    hint: copy.results.paymentHint,
    help: copy.help.payment,
  };
  const duration: CalculatorFact = {
    id: "duration",
    label: copy.results.duration,
    value: copy.results.durationValue(oneDecimal(result.months / 12)),
    hint: copy.results.durationHint(whole(result.months)),
  };
  const [lead, other] =
    mode === "payment" ? [duration, payment] : [payment, duration];
  const facts: CalculatorFact[] = [
    other,
    {
      id: "total-paid",
      label: copy.results.totalPaid,
      value: money(result.totalPaid, false),
      hint: copy.results.totalPaidHint,
    },
  ];
  if (result.balanceAfterFixed != null && fixedYears != null) {
    facts.push({
      id: "balance-after-fixed",
      label: copy.results.balanceAfterFixed(oneDecimal(fixedYears)),
      value: money(result.balanceAfterFixed, false),
      hint: copy.results.balanceAfterFixedHint(
        money(result.interestDuringFixed ?? 0, false),
      ),
      help: copy.help.balanceAfterFixed,
    });
  }
  return (
    <>
      <div className={CALCULATOR_HERO_GRID_CLASS}>
        <KpiCard
          label={lead.label}
          value={lead.value}
          hint={lead.hint ?? undefined}
          labelHelp={lead.help?.text}
          labelHelpAriaLabel={lead.help?.ariaLabel}
          accent
          className={REPORTS_KPI_CARD_CLASS}
        />
        <KpiCard
          label={copy.results.totalInterest}
          value={money(result.totalInterest, false)}
          hint={copy.results.totalInterestHint}
          className={REPORTS_KPI_CARD_CLASS}
        />
      </div>
      <CalculatorFactList facts={facts} testId="loan-facts" />
    </>
  );
}

/** Yearly chart and the repayment table under it. */
function LoanSchedule({
  copy,
  result,
  fixedYears,
  money,
  whole,
}: {
  copy: LoanCalculatorCopy;
  result: LoanOk;
  fixedYears: number | null;
  money: Money;
  whole: Decimal;
}) {
  const columns = [
    { id: "year", label: copy.table.year },
    { id: "payment", label: copy.table.payment, numeric: true },
    { id: "interest", label: copy.table.interest, numeric: true },
    { id: "repayment", label: copy.table.repayment, numeric: true },
    { id: "balance", label: copy.table.balance, numeric: true },
  ] as const;
  // The loan year in which the fixed rate ends (10,5 → year 11), while the
  // loan still runs: what is owed then gets refinanced.
  const fixedEndYear =
    fixedYears != null && Math.ceil(fixedYears) <= result.rows.length
      ? Math.ceil(fixedYears)
      : null;
  const rows = result.rows.map((row) => ({
    id: String(row.year),
    emphasis: row.year === fixedEndYear,
    cells: {
      year: whole(row.year),
      payment: money(row.payment, false),
      interest: money(row.interest, false),
      repayment: money(row.repayment, false),
      balance: money(row.balance, false),
    },
  }));

  return (
    <div className="space-y-6">
      <LoanYearChart
        rows={result.rows}
        title={copy.chart.title}
        help={copy.help.chart}
        interestLabel={copy.chart.interest}
        repaymentLabel={copy.chart.repayment}
        yearLabel={copy.table.year}
        markYear={fixedEndYear}
        ariaLabel={copy.chart.aria(
          whole(result.rows.length),
          money(result.totalInterest, false),
        )}
      />
      <CalculatorDetailSection title={copy.table.title}>
        <CalculatorTable
          caption={copy.table.title}
          columns={columns}
          rows={rows}
          testId="loan-schedule"
          fold={{
            showAll: copy.fold.showAll(whole(rows.length)),
            showLess: copy.fold.showLess,
          }}
        />
      </CalculatorDetailSection>
    </div>
  );
}

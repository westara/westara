"use client";

import dynamic from "next/dynamic";
import { useId } from "react";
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
import { InvestmentInputsSection } from "@/components/captain/calculators/investment-calculator-inputs";
import { KpiCard } from "@/components/captain/kpi-card";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import {
  type InvestmentCalculatorCopy,
  useInvestmentCalculatorCopy,
} from "@/hooks/use-investment-calculator-copy";
import { useInvestmentCalculatorInputs } from "@/hooks/use-investment-calculator-inputs";
import { INVESTMENT_FORMULAS } from "@/lib/captain/calculators/calculator-formulas-shared";
import type { InvestmentResult } from "@/lib/captain/calculators/investment-shared";
import { formatPercentPoints } from "@/lib/captain/core/formatters";
import { REPORTS_KPI_CARD_CLASS } from "@/lib/captain/reports/reports-ui-shared";

const InvestmentCashFlowChart = dynamic(
  () =>
    import("@/components/captain/calculators/investment-cash-flow-chart").then(
      (mod) => mod.InvestmentCashFlowChart,
    ),
  { ssr: false },
);

type Money = (value: number, precise?: boolean) => string;
type Signed = (value: number | null | undefined) => string;
type Decimal = (value: number) => string;
type Percent = (value: number | null) => string;
type InvestmentOk = Extract<InvestmentResult, { kind: "ok" }>;

export function InvestmentCalculatorPanel() {
  const copy = useInvestmentCalculatorCopy();
  const { money, signed, currency, formatLocale } = useFormatBaseMoney();
  const oneDecimal = useCalculatorDecimal(formatLocale, 1);
  const whole = useCalculatorDecimal(formatLocale, 0);
  const percent: Percent = (value) =>
    value == null ? "—" : formatPercentPoints(value, formatLocale, 2);
  const ids = useId();
  const investment = useInvestmentCalculatorInputs();
  const { result } = investment;

  return (
    <div className="space-y-6" data-testid="investment-calculator">
      <p className="captain-type-meta max-w-prose text-muted-foreground">
        {copy.intro}
      </p>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <InvestmentInputsSection
          idPrefix={ids}
          copy={copy}
          currency={currency}
          state={investment.state}
        />
        <InvestmentResultsSection
          idPrefix={ids}
          copy={copy}
          result={result}
          money={money}
          signed={signed}
          oneDecimal={oneDecimal}
          whole={whole}
          percent={percent}
        />
      </div>

      {result.kind === "ok" ? (
        <InvestmentDetails
          copy={copy}
          result={result}
          growthPct={investment.growthPct}
          signed={signed}
          money={money}
          whole={whole}
          percent={percent}
        />
      ) : null}

      <CalculatorFormulas
        title={copy.formulasTitle}
        formulas={[
          {
            id: "financing",
            label: copy.sections.financing,
            math: INVESTMENT_FORMULAS.financing,
          },
          {
            id: "flows",
            label: copy.table.net,
            math: INVESTMENT_FORMULAS.flows,
          },
          { id: "npv", label: copy.results.npv, math: INVESTMENT_FORMULAS.npv },
          {
            id: "wacc",
            label: copy.results.wacc,
            math: INVESTMENT_FORMULAS.wacc,
          },
          { id: "irr", label: copy.results.irr, math: INVESTMENT_FORMULAS.irr },
          {
            id: "payback",
            label: copy.results.payback,
            math: INVESTMENT_FORMULAS.payback,
          },
        ]}
        legend={copy.formulasLegend}
        testId="investment-formulas"
      />
      <p
        className="captain-type-meta text-muted-foreground"
        data-testid="investment-disclaimer"
      >
        {copy.disclaimer}
      </p>
    </div>
  );
}

function irrLabel(
  result: InvestmentOk,
  copy: InvestmentCalculatorCopy,
  percent: Percent,
) {
  return result.irr == null ? copy.results.irrNone : percent(result.irr * 100);
}

function InvestmentResultsSection({
  idPrefix,
  copy,
  result,
  money,
  signed,
  oneDecimal,
  whole,
  percent,
}: {
  idPrefix: string;
  copy: InvestmentCalculatorCopy;
  result: InvestmentResult;
  money: Money;
  signed: Signed;
  oneDecimal: Decimal;
  whole: Decimal;
  percent: Percent;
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
          ? copy.issue(result.issues[0] ?? "investment_missing")
          : `${copy.results.npv}: ${signed(result.npv)} · ${copy.results.irr}: ${irrLabel(result, copy, percent)}`}
      </p>
      {result.kind === "incomplete" ? (
        <CalculatorIssues
          issues={result.issues.map((issue) => copy.issue(issue))}
          testId="investment-issues"
        />
      ) : (
        <InvestmentFigures
          copy={copy}
          result={result}
          money={money}
          signed={signed}
          oneDecimal={oneDecimal}
          whole={whole}
          percent={percent}
        />
      )}
    </section>
  );
}

/** Value today and return lead; the rest reads as a short ledger. */
function InvestmentFigures({
  copy,
  result,
  money,
  signed,
  oneDecimal,
  whole,
  percent,
}: {
  copy: InvestmentCalculatorCopy;
  result: InvestmentOk;
  money: Money;
  signed: Signed;
  oneDecimal: Decimal;
  whole: Decimal;
  percent: Percent;
}) {
  const facts: CalculatorFact[] = [
    {
      id: "payback",
      label: copy.results.payback,
      value:
        result.paybackYears == null
          ? copy.results.paybackNever(whole(result.rows.length - 1))
          : copy.results.paybackValue(oneDecimal(result.paybackYears)),
      hint: copy.results.paybackHint,
    },
    {
      id: "total-net",
      label: copy.results.totalNet,
      value: signed(result.totalNet),
      hint: copy.results.totalNetHint,
    },
    {
      id: "wacc",
      label: copy.results.wacc,
      value: percent(result.wacc * 100),
      hint: copy.results.waccHint(percent(result.discountRate * 100)),
      help: copy.help.wacc,
    },
    {
      id: "equity",
      label: copy.results.equity,
      value: money(result.equity, false),
      hint:
        result.loanAmount <= 0
          ? copy.results.equityHintNoLoan
          : result.bankFee > 0
            ? copy.results.equityHint(
                money(result.loanAmount, false),
                money(result.bankFee, false),
              )
            : copy.results.equityHintNoFee(money(result.loanAmount, false)),
      help: copy.help.equity,
    },
  ];
  if (result.loanAmount > 0) {
    facts.push({
      id: "payment",
      label: copy.results.payment,
      value: money(result.monthlyPayment),
      hint: copy.results.paymentHint(money(result.totalInterest, false)),
      help: copy.help.payment,
    });
  }
  return (
    <>
      <div className={CALCULATOR_HERO_GRID_CLASS}>
        <KpiCard
          label={copy.results.npv}
          value={signed(result.npv)}
          hint={copy.results.npvHint}
          labelHelp={copy.help.npv.text}
          labelHelpAriaLabel={copy.help.npv.ariaLabel}
          accent
          className={REPORTS_KPI_CARD_CLASS}
        />
        <KpiCard
          label={copy.results.irr}
          value={irrLabel(result, copy, percent)}
          hint={
            result.irr == null ? copy.results.irrNoneHint : copy.results.irrHint
          }
          labelHelp={copy.help.irr.text}
          labelHelpAriaLabel={copy.help.irr.ariaLabel}
          className={REPORTS_KPI_CARD_CLASS}
        />
      </div>
      <CalculatorFactList facts={facts} testId="investment-facts" />
    </>
  );
}

/** Chart, growth sensitivity and the year-by-year table. */
function InvestmentDetails({
  copy,
  result,
  growthPct,
  signed,
  money,
  whole,
  percent,
}: {
  copy: InvestmentCalculatorCopy;
  result: InvestmentOk;
  growthPct: number;
  signed: Signed;
  money: Money;
  whole: Decimal;
  percent: Percent;
}) {
  const yearLabel = (year: number) =>
    year === 0 ? copy.table.start : whole(year);

  const sensitivityColumns = [
    { id: "growth", label: copy.sensitivity.growth },
    { id: "npv", label: copy.sensitivity.npv, numeric: true },
    { id: "irr", label: copy.sensitivity.irr, numeric: true },
  ] as const;
  const sensitivityRows = result.sensitivity.map((row) => {
    const yours = Math.abs(row.growthPct - growthPct) < 1e-9;
    const growth = percent(row.growthPct);
    return {
      id: String(row.growthPct),
      emphasis: yours,
      cells: {
        growth: yours ? `${growth} · ${copy.sensitivity.yours}` : growth,
        npv: signed(row.npv),
        irr: row.irr == null ? copy.results.irrNone : percent(row.irr * 100),
      },
    };
  });

  const yearColumns = [
    { id: "year", label: copy.table.year },
    { id: "inflow", label: copy.table.inflow, numeric: true },
    { id: "debtService", label: copy.table.debtService, numeric: true },
    { id: "net", label: copy.table.net, numeric: true },
    { id: "cumulative", label: copy.table.cumulative, numeric: true },
  ] as const;
  // First year the running total is no longer below zero.
  const paybackYear =
    result.paybackYears == null ? null : Math.ceil(result.paybackYears);
  const yearRows = result.rows.map((row) => ({
    id: String(row.year),
    emphasis: row.year > 0 && row.year === paybackYear,
    cells: {
      year: yearLabel(row.year),
      inflow: row.year === 0 ? "—" : money(row.inflow, false),
      debtService: row.year === 0 ? "—" : money(row.debtService, false),
      net: signed(row.net),
      cumulative: signed(row.cumulative),
    },
  }));

  return (
    <div className="space-y-6">
      <InvestmentCashFlowChart
        rows={result.rows}
        title={copy.chart.title}
        help={copy.help.chart}
        netLabel={copy.chart.net}
        cumulativeLabel={copy.chart.cumulative}
        yearLabel={copy.table.year}
        startLabel={copy.table.start}
        ariaLabel={copy.chart.aria(
          whole(result.rows.length - 1),
          signed(result.totalNet),
        )}
      />
      {sensitivityRows.length > 0 ? (
        <CalculatorDetailSection title={copy.sensitivity.title}>
          <CalculatorTable
            caption={copy.sensitivity.title}
            columns={sensitivityColumns}
            rows={sensitivityRows}
            testId="investment-sensitivity"
            minWidthClass="min-w-[20rem]"
          />
        </CalculatorDetailSection>
      ) : null}
      <CalculatorDetailSection title={copy.table.title}>
        <CalculatorTable
          caption={copy.table.title}
          columns={yearColumns}
          rows={yearRows}
          testId="investment-years-table"
          fold={{
            showAll: copy.fold.showAll(whole(yearRows.length - 1)),
            showLess: copy.fold.showLess,
          }}
        />
      </CalculatorDetailSection>
    </div>
  );
}

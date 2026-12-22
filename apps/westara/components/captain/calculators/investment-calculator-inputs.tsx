"use client";

import type { ReactNode } from "react";

import {
  CALCULATOR_HINT_CLASS,
  CalculatorInputsSection,
  CalculatorMoneyField,
  CalculatorNumberField,
} from "@/components/captain/calculators/calculator-fields";
import {
  SegmentedControl,
  type SegmentedOption,
} from "@/components/ui/segmented-control";
import type { InvestmentCalculatorCopy } from "@/hooks/use-investment-calculator-copy";
import type { InvestmentDiscountBasis } from "@/lib/captain/calculators/investment-shared";

/** Input strings the captain edits on the investment tab. */
export type InvestmentInputStrings = {
  investment: string;
  loanShare: string;
  loanRate: string;
  loanTerm: string;
  bankFee: string;
  annualInflow: string;
  years: string;
  growth: string;
  residual: string;
  costOfEquity: string;
  taxRate: string;
  sensitivityFrom: string;
  sensitivityTo: string;
  sensitivitySteps: string;
};

export const EMPTY_INVESTMENT_INPUTS: InvestmentInputStrings = {
  investment: "",
  loanShare: "",
  loanRate: "",
  loanTerm: "",
  bankFee: "",
  annualInflow: "",
  years: "",
  growth: "",
  residual: "",
  costOfEquity: "",
  taxRate: "",
  sensitivityFrom: "",
  sensitivityTo: "",
  sensitivitySteps: "",
};

/** One steady amount, or one amount per year (the portal's cash-flow list). */
export type InvestmentInflowMode = "steady" | "perYear";

export type InvestmentInputsState = {
  values: InvestmentInputStrings;
  set: (key: keyof InvestmentInputStrings, value: string) => void;
  inflowMode: InvestmentInflowMode;
  setInflowMode: (mode: InvestmentInflowMode) => void;
  /** Per-year amounts, index 0 = year 1. */
  perYear: readonly string[];
  setPerYear: (index: number, value: string) => void;
  /** Rows shown in per-year mode; 0 until the years are typed. */
  perYearCount: number;
  discountBasis: InvestmentDiscountBasis;
  setDiscountBasis: (basis: InvestmentDiscountBasis) => void;
  /** Loan rate, term and fee only matter once part of the price is a loan. */
  hasLoan: boolean;
};

type InvestmentInputsSectionProps = {
  idPrefix: string;
  copy: InvestmentCalculatorCopy;
  currency: string;
  state: InvestmentInputsState;
};

export function InvestmentInputsSection({
  idPrefix,
  copy,
  currency,
  state,
}: InvestmentInputsSectionProps) {
  const id = (key: string) => `${idPrefix}-${key}`;
  return (
    <CalculatorInputsSection id={id("inputs")} title={copy.inputsTitle}>
      <FinancingGroup id={id} copy={copy} currency={currency} state={state} />
      <InflowsGroup id={id} copy={copy} currency={currency} state={state} />
      <ValuationGroup id={id} copy={copy} state={state} />
      <SensitivityGroup id={id} copy={copy} state={state} />
    </CalculatorInputsSection>
  );
}

type GroupProps = {
  id: (key: string) => string;
  copy: InvestmentCalculatorCopy;
  state: InvestmentInputsState;
};

function FinancingGroup({
  id,
  copy,
  currency,
  state,
}: GroupProps & { currency: string }) {
  const { values, set } = state;
  return (
    <InputGroup id={id("financing")} title={copy.sections.financing}>
      <CalculatorMoneyField
        id={id("investment")}
        label={copy.inputs.investment}
        currency={currency}
        value={values.investment}
        onChange={(value) => set("investment", value)}
        hint={copy.inputs.investmentHint}
        help={copy.help.investment}
        testId="investment-amount"
      />
      <CalculatorNumberField
        id={id("loan-share")}
        label={copy.inputs.loanShare}
        hint={copy.inputs.loanShareHint}
        help={copy.help.loanShare}
        value={values.loanShare}
        onChange={(value) => set("loanShare", value)}
        unit="%"
        maxFractionDigits={1}
        testId="investment-loan-share"
      />
      {state.hasLoan ? (
        <>
          <CalculatorNumberField
            id={id("loan-rate")}
            label={copy.inputs.loanRate}
            hint={copy.inputs.loanRateHint}
            help={copy.help.loanRate}
            value={values.loanRate}
            onChange={(value) => set("loanRate", value)}
            unit="%"
            maxFractionDigits={3}
            testId="investment-loan-rate"
          />
          <CalculatorNumberField
            id={id("loan-term")}
            label={copy.inputs.loanTerm}
            hint={copy.inputs.loanTermHint}
            value={values.loanTerm}
            onChange={(value) => set("loanTerm", value)}
            maxFractionDigits={1}
            testId="investment-loan-term"
          />
          <CalculatorNumberField
            id={id("bank-fee")}
            label={copy.inputs.bankFee}
            hint={copy.inputs.bankFeeHint}
            help={copy.help.bankFee}
            value={values.bankFee}
            onChange={(value) => set("bankFee", value)}
            unit="%"
            testId="investment-bank-fee"
          />
        </>
      ) : null}
    </InputGroup>
  );
}

function InflowsGroup({
  id,
  copy,
  currency,
  state,
}: GroupProps & { currency: string }) {
  const { values, set } = state;
  const modeOptions: SegmentedOption<InvestmentInflowMode>[] = [
    { value: "steady", label: copy.inflowMode.steady },
    { value: "perYear", label: copy.inflowMode.perYear },
  ];
  return (
    <InputGroup id={id("inflows")} title={copy.sections.inflows} divided>
      <CalculatorNumberField
        id={id("years")}
        label={copy.inputs.years}
        hint={copy.inputs.yearsHint}
        value={values.years}
        onChange={(value) => set("years", value)}
        maxFractionDigits={0}
        testId="investment-years"
      />
      <SegmentedControl
        options={modeOptions}
        value={state.inflowMode}
        onChange={state.setInflowMode}
        aria-label={copy.inflowMode.aria}
      />
      {state.inflowMode === "steady" ? (
        <CalculatorMoneyField
          id={id("inflow")}
          label={copy.inputs.annualInflow}
          currency={currency}
          value={values.annualInflow}
          onChange={(value) => set("annualInflow", value)}
          hint={copy.inputs.annualInflowHint}
          help={copy.help.annualInflow}
          testId="investment-annual-inflow"
        />
      ) : (
        <PerYearFields id={id} copy={copy} currency={currency} state={state} />
      )}
      <CalculatorNumberField
        id={id("growth")}
        label={copy.inputs.growth}
        hint={copy.inputs.growthHint}
        help={copy.help.growth}
        value={values.growth}
        onChange={(value) => set("growth", value)}
        unit="%"
        allowNegative
        testId="investment-growth"
      />
      <CalculatorMoneyField
        id={id("residual")}
        label={copy.inputs.residual}
        currency={currency}
        value={values.residual}
        onChange={(value) => set("residual", value)}
        hint={copy.inputs.residualHint}
        testId="investment-residual"
      />
    </InputGroup>
  );
}

/** 1, 2, …, count. */
function yearNumbers(count: number): number[] {
  return Array.from({ length: count }, (_, index) => index + 1);
}

/** One money field per year, as many as the years typed above. */
function PerYearFields({
  id,
  copy,
  currency,
  state,
}: GroupProps & { currency: string }) {
  if (state.perYearCount === 0) {
    return (
      <p
        className={CALCULATOR_HINT_CLASS}
        data-testid="investment-per-year-empty"
      >
        {copy.inputs.perYearNeedsYears}
      </p>
    );
  }
  return (
    <div className="space-y-3" data-testid="investment-per-year">
      <p className={CALCULATOR_HINT_CLASS}>{copy.inputs.perYearHint}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {yearNumbers(state.perYearCount).map((year) => (
          <CalculatorMoneyField
            key={year}
            id={id(`year-${year}`)}
            label={copy.inputs.perYearLabel(String(year))}
            currency={currency}
            value={state.perYear[year - 1] ?? ""}
            onChange={(value) => state.setPerYear(year - 1, value)}
            hint={null}
            testId={`investment-year-${year}`}
          />
        ))}
      </div>
    </div>
  );
}

function ValuationGroup({ id, copy, state }: GroupProps) {
  const { values, set } = state;
  const basisOptions: SegmentedOption<InvestmentDiscountBasis>[] = [
    { value: "equity", label: copy.discountBasis.equity },
    { value: "wacc", label: copy.discountBasis.wacc },
  ];
  return (
    <InputGroup id={id("valuation")} title={copy.sections.valuation} divided>
      <CalculatorNumberField
        id={id("cost-of-equity")}
        label={copy.inputs.costOfEquity}
        hint={copy.inputs.costOfEquityHint}
        help={copy.help.costOfEquity}
        value={values.costOfEquity}
        onChange={(value) => set("costOfEquity", value)}
        unit="%"
        testId="investment-cost-of-equity"
      />
      <CalculatorNumberField
        id={id("tax-rate")}
        label={copy.inputs.taxRate}
        hint={copy.inputs.taxRateHint}
        help={copy.help.taxRate}
        value={values.taxRate}
        onChange={(value) => set("taxRate", value)}
        unit="%"
        maxFractionDigits={1}
        testId="investment-tax-rate"
      />
      <div className="space-y-1.5">
        <SegmentedControl
          options={basisOptions}
          value={state.discountBasis}
          onChange={state.setDiscountBasis}
          aria-label={copy.discountBasis.aria}
        />
        <p className={CALCULATOR_HINT_CLASS}>
          {state.discountBasis === "wacc"
            ? copy.discountBasis.waccHint
            : copy.discountBasis.equityHint}
        </p>
      </div>
    </InputGroup>
  );
}

function SensitivityGroup({ id, copy, state }: GroupProps) {
  const { values, set } = state;
  return (
    <InputGroup
      id={id("sensitivity")}
      title={copy.sections.sensitivity}
      divided
    >
      <p className={CALCULATOR_HINT_CLASS}>{copy.inputs.sensitivityHint}</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <CalculatorNumberField
          id={id("sens-from")}
          label={copy.inputs.sensitivityFrom}
          hint={null}
          value={values.sensitivityFrom}
          onChange={(value) => set("sensitivityFrom", value)}
          unit="%"
          allowNegative
          testId="investment-sensitivity-from"
        />
        <CalculatorNumberField
          id={id("sens-to")}
          label={copy.inputs.sensitivityTo}
          hint={null}
          value={values.sensitivityTo}
          onChange={(value) => set("sensitivityTo", value)}
          unit="%"
          allowNegative
          testId="investment-sensitivity-to"
        />
        <CalculatorNumberField
          id={id("sens-steps")}
          label={copy.inputs.sensitivitySteps}
          hint={null}
          value={values.sensitivitySteps}
          onChange={(value) => set("sensitivitySteps", value)}
          maxFractionDigits={0}
          testId="investment-sensitivity-steps"
        />
      </div>
    </InputGroup>
  );
}

/** Titled group of fields; later groups sit under a hairline. */
function InputGroup({
  id,
  title,
  divided = false,
  children,
}: {
  id: string;
  title: string;
  divided?: boolean;
  children: ReactNode;
}) {
  return (
    <fieldset
      aria-labelledby={id}
      className={
        divided
          ? "min-w-0 space-y-5 border-t border-border/40 pt-5"
          : "min-w-0 space-y-5"
      }
    >
      <h3 id={id} className="bridge-section-label">
        {title}
      </h3>
      {children}
    </fieldset>
  );
}

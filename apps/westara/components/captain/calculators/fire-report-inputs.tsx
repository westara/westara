"use client";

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
import type { FireReportCopy } from "@/hooks/use-fire-report-copy";

export type FireWealthBasis = "liquid" | "withSachwerte";

/** Input strings the captain edits on the FIRE tab. */
export type FireInputStrings = {
  annualSpend: string;
  monthlySaving: string;
  withdrawalRate: string;
  realReturn: string;
  targetYears: string;
};

export type FireInputsState = {
  values: FireInputStrings;
  set: (key: keyof FireInputStrings, value: string) => void;
  basis: FireWealthBasis;
  setBasis: (basis: FireWealthBasis) => void;
};

const HINT_CLASS = CALCULATOR_HINT_CLASS;

type FireInputsSectionProps = {
  idPrefix: string;
  copy: FireReportCopy;
  currency: string;
  state: FireInputsState;
  showSachwerte: boolean;
  /** Starting wealth, already formatted. */
  wealthLabel: string;
  spendHint: string;
  savingHint: string | null;
  onFillSpend: (() => void) | null;
  onFillSaving: (() => void) | null;
};

export function FireInputsSection({
  idPrefix,
  copy,
  currency,
  state,
  showSachwerte,
  wealthLabel,
  spendHint,
  savingHint,
  onFillSpend,
  onFillSaving,
}: FireInputsSectionProps) {
  const { values, set } = state;
  const basisOptions: SegmentedOption<FireWealthBasis>[] = [
    { value: "liquid", label: copy.basis.liquid },
    { value: "withSachwerte", label: copy.basis.withSachwerte },
  ];

  return (
    <CalculatorInputsSection id={`${idPrefix}-inputs`} title={copy.inputsTitle}>
      <div className="space-y-2">
        {showSachwerte ? (
          <SegmentedControl
            options={basisOptions}
            value={state.basis}
            onChange={state.setBasis}
            aria-label={copy.basis.aria}
          />
        ) : null}
        <p className={HINT_CLASS}>{copy.basis.hint(wealthLabel)}</p>
      </div>

      <CalculatorMoneyField
        id={`${idPrefix}-spend`}
        label={copy.inputs.annualSpend}
        currency={currency}
        value={values.annualSpend}
        onChange={(value) => set("annualSpend", value)}
        hint={spendHint}
        fillLabel={copy.inputs.annualSpendFill}
        fillAriaLabel={copy.inputs.annualSpendFillAria}
        onFill={onFillSpend}
        testId="fire-annual-spend"
      />
      <CalculatorMoneyField
        id={`${idPrefix}-saving`}
        label={copy.inputs.monthlySaving}
        currency={currency}
        value={values.monthlySaving}
        onChange={(value) => set("monthlySaving", value)}
        hint={savingHint}
        fillLabel={copy.inputs.monthlySavingFill}
        fillAriaLabel={copy.inputs.monthlySavingFillAria}
        onFill={onFillSaving}
        testId="fire-monthly-saving"
      />

      <CalculatorNumberField
        id={`${idPrefix}-rate`}
        label={copy.inputs.withdrawalRate}
        hint={copy.inputs.withdrawalRateHint}
        value={values.withdrawalRate}
        onChange={(value) => set("withdrawalRate", value)}
        unit="%"
        testId="fire-withdrawal-rate"
      />
      <CalculatorNumberField
        id={`${idPrefix}-return`}
        label={copy.inputs.realReturn}
        hint={copy.inputs.realReturnHint}
        value={values.realReturn}
        onChange={(value) => set("realReturn", value)}
        unit="%"
        allowNegative
        testId="fire-real-return"
      />
      <CalculatorNumberField
        id={`${idPrefix}-years`}
        label={copy.inputs.targetYears}
        hint={copy.inputs.targetYearsHint}
        value={values.targetYears}
        onChange={(value) => set("targetYears", value)}
        maxFractionDigits={0}
        testId="fire-target-years"
      />
    </CalculatorInputsSection>
  );
}

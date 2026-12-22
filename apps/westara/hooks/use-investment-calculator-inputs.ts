"use client";

import { useCallback, useState } from "react";

import {
  EMPTY_INVESTMENT_INPUTS,
  type InvestmentInflowMode,
  type InvestmentInputStrings,
  type InvestmentInputsState,
} from "@/components/captain/calculators/investment-calculator-inputs";
import {
  parseCalculatorAmount,
  parseCalculatorNumber,
} from "@/lib/captain/calculators/calculator-input-shared";
import {
  computeInvestment,
  INVESTMENT_MAX_YEARS,
  type InvestmentDiscountBasis,
  type InvestmentInputs,
} from "@/lib/captain/calculators/investment-shared";

/** Per-year rows to show: the typed years, whole and within range; else 0. */
function perYearRowCount(years: number | null): number {
  if (years == null || !Number.isFinite(years)) return 0;
  const count = Math.round(years);
  return count >= 1 && count <= INVESTMENT_MAX_YEARS ? count : 0;
}

/** Everything the captain typed on the investment tab, and the result. */
export function useInvestmentCalculatorInputs() {
  const [values, setValues] = useState<InvestmentInputStrings>(
    EMPTY_INVESTMENT_INPUTS,
  );
  const [inflowMode, setInflowMode] = useState<InvestmentInflowMode>("steady");
  const [perYear, setPerYearValues] = useState<string[]>([]);
  const [discountBasis, setDiscountBasis] =
    useState<InvestmentDiscountBasis>("equity");

  const set = useCallback(
    (key: keyof InvestmentInputStrings, value: string) =>
      setValues((prev) => ({ ...prev, [key]: value })),
    [],
  );
  const setPerYear = useCallback(
    (index: number, value: string) =>
      setPerYearValues((prev) => {
        const next = [...prev];
        while (next.length <= index) next.push("");
        next[index] = value;
        return next;
      }),
    [],
  );

  const num = (key: keyof InvestmentInputStrings) =>
    parseCalculatorNumber(values[key]);
  const amount = (key: keyof InvestmentInputStrings) =>
    parseCalculatorAmount(values[key]);

  const years = num("years");
  const perYearCount = perYearRowCount(years);
  const loanSharePct = num("loanShare");

  const inputs: InvestmentInputs = {
    investment: amount("investment"),
    loanSharePct,
    loanRatePct: num("loanRate"),
    loanTermYears: num("loanTerm"),
    bankFeePct: num("bankFee"),
    annualInflow: amount("annualInflow"),
    inflowsByYear:
      inflowMode === "perYear"
        ? Array.from({ length: perYearCount }, (_, index) =>
            parseCalculatorAmount(perYear[index] ?? ""),
          )
        : null,
    years,
    growthPct: num("growth"),
    residualValue: amount("residual"),
    costOfEquityPct: num("costOfEquity"),
    taxRatePct: num("taxRate"),
    discountBasis,
    sensitivityFromPct: num("sensitivityFrom"),
    sensitivityToPct: num("sensitivityTo"),
    sensitivitySteps: num("sensitivitySteps"),
  };

  const state: InvestmentInputsState = {
    values,
    set,
    inflowMode,
    setInflowMode,
    perYear,
    setPerYear,
    perYearCount,
    discountBasis,
    setDiscountBasis,
    hasLoan: loanSharePct != null && loanSharePct > 0,
  };

  return {
    state,
    growthPct: inputs.growthPct ?? 0,
    result: computeInvestment(inputs),
  };
}

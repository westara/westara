/**
 * Investment (Investition) illustration — pure math, client-safe.
 *
 * Ported from the old Partner Portal "Investment Financial Calculator" with
 * every input it had: investment, share on a loan, loan rate, bank fee, cost
 * of equity, tax rate, inflation (here: yearly growth of the inflow), a list
 * of cash flows per year, and an inflation sensitivity range (from, to,
 * steps). Outputs as in the portal: debt, equity, bank fee, monthly loan
 * payment, WACC, NPV, IRR and the sensitivity table.
 *
 * Changes from the portal:
 *
 * - The loan has its own term. The portal tied it to the number of inflow
 *   years. A balance still open at the end is repaid in the last year.
 * - A 0 % loan works (the portal divided 0 by 0).
 * - NPV is discounted at the cost of equity by default, because the flows
 *   are what is left for you after the loan payments. Discounting them at
 *   the WACC, as the portal did, stays available as a choice.
 * - Steady inflow (one amount) or one amount per year, as the portal's list.
 *   An optional sale value at the end.
 * - IRR falls back to bisection when Newton does not settle, and says
 *   "none" when the flows never change sign.
 *
 * The captain types every rate; there are no defaults. Not advice.
 */

import {
  annuityPayment,
  LOAN_MAX_YEARS,
  LOAN_RATE_MAX_PCT,
  loanMonthlyRate,
  loanSchedule,
} from "@/lib/captain/calculators/loan-shared";

/** Longest horizon, in years. */
export const INVESTMENT_MAX_YEARS = 50;

/** Accepted yearly growth (inflation) range of the inflow, in percent. */
export const INVESTMENT_GROWTH_MIN_PCT = -20;
export const INVESTMENT_GROWTH_MAX_PCT = 20;

/** Accepted cost-of-equity range, in percent per year. */
export const INVESTMENT_COST_OF_EQUITY_MAX_PCT = 50;

/** Upfront bank fee cap, in percent of the loan. */
export const INVESTMENT_BANK_FEE_MAX_PCT = 10;

/** Growth steps (percentage points) when no sensitivity range is typed. */
export const INVESTMENT_SENSITIVITY_STEPS_PP = [-2, -1, 0, 1, 2] as const;

/** Most scenarios in a typed sensitivity range. */
export const INVESTMENT_SENSITIVITY_MAX_STEPS = 11;

/** What the cash flows after loan payments are discounted at. */
export type InvestmentDiscountBasis = "equity" | "wacc";

export type InvestmentInputs = {
  /** Purchase price / total investment at the start. */
  investment: number | null;
  /** Share of the investment on a loan, percent. Empty = no loan. */
  loanSharePct: number | null;
  /** Nominal loan rate, percent per year. */
  loanRatePct: number | null;
  /** Loan term in years. */
  loanTermYears: number | null;
  /** One-off bank fee in percent of the loan. Empty = none. */
  bankFeePct: number | null;
  /** Same net inflow every year before growth. Used without `inflowsByYear`. */
  annualInflow: number | null;
  /**
   * One net inflow per year (the portal's cash-flow list), before growth.
   * Null = steady inflow from `annualInflow`.
   */
  inflowsByYear: readonly (number | null)[] | null;
  /** How many years the inflow runs. */
  years: number | null;
  /** Yearly growth (inflation) of the inflow in percent. Empty = flat. */
  growthPct: number | null;
  /** Sale or residual value at the end. Empty = none. */
  residualValue: number | null;
  /** Cost of equity: the return your own money should earn, percent. */
  costOfEquityPct: number | null;
  /** Tax rate for the loan-interest tax shield in the WACC. Empty = 0. */
  taxRatePct: number | null;
  /** Discount at the cost of equity or at the WACC (as the portal). */
  discountBasis: InvestmentDiscountBasis;
  /** Optional sensitivity range: growth from, to (percent) and steps. */
  sensitivityFromPct: number | null;
  sensitivityToPct: number | null;
  sensitivitySteps: number | null;
};

export type InvestmentInputIssue =
  | "investment_missing"
  | "inflow_missing"
  | "years_missing"
  | "years_out_of_range"
  | "loan_share_out_of_range"
  | "loan_rate_missing"
  | "loan_rate_out_of_range"
  | "loan_term_missing"
  | "loan_term_out_of_range"
  | "bank_fee_out_of_range"
  | "growth_out_of_range"
  | "residual_out_of_range"
  | "cost_of_equity_missing"
  | "cost_of_equity_out_of_range"
  | "tax_rate_out_of_range"
  | "sensitivity_incomplete"
  | "sensitivity_out_of_range";

export type InvestmentYearRow = {
  /** 0 is the start (your money and the bank fee). */
  year: number;
  inflow: number;
  /** Loan payments in this year, incl. a final repayment of an open balance. */
  debtService: number;
  /** What is left for you: inflow − debt service (year 0: −equity − fee). */
  net: number;
  /** Running total of `net`. */
  cumulative: number;
};

export type InvestmentSensitivityRow = {
  growthPct: number;
  npv: number;
  irr: number | null;
};

export type InvestmentResult =
  | { kind: "incomplete"; issues: InvestmentInputIssue[] }
  | {
      kind: "ok";
      /** Debt: the part of the investment on a loan. */
      loanAmount: number;
      equity: number;
      bankFee: number;
      /** 0 without a loan. */
      monthlyPayment: number;
      totalInterest: number;
      /** Weighted cost of capital, as a fraction (portal formula). */
      wacc: number;
      /** Rate the NPV was discounted at, as a fraction. */
      discountRate: number;
      rows: InvestmentYearRow[];
      npv: number;
      /** Yearly IRR as a fraction; null when there is none. */
      irr: number | null;
      /** Years until the running total turns positive; null if never. */
      paybackYears: number | null;
      /** Sum of all net flows, undiscounted. */
      totalNet: number;
      sensitivity: InvestmentSensitivityRow[];
    };

function finite(value: number | null | undefined): number {
  return value != null && Number.isFinite(value) ? value : 0;
}

function inRange(value: number, min: number, max: number): boolean {
  return Number.isFinite(value) && value >= min && value <= max;
}

/** Net present value. `flows[0]` is today, `flows[t]` is the end of year t. */
export function npv(rate: number, flows: readonly number[]): number {
  let total = 0;
  for (let t = 0; t < flows.length; t += 1) {
    total += (flows[t] ?? 0) / (1 + rate) ** t;
  }
  return total;
}

function hasSignChange(flows: readonly number[]): boolean {
  let positive = false;
  let negative = false;
  for (const flow of flows) {
    if (flow > 0) positive = true;
    if (flow < 0) negative = true;
  }
  return positive && negative;
}

function newtonIrr(flows: readonly number[]): number | null {
  let rate = 0.1;
  for (let i = 0; i < 100; i += 1) {
    let value = 0;
    let slope = 0;
    for (let t = 0; t < flows.length; t += 1) {
      const flow = flows[t] ?? 0;
      value += flow / (1 + rate) ** t;
      if (t > 0) slope -= (t * flow) / (1 + rate) ** (t + 1);
    }
    if (Math.abs(slope) < 1e-10) return null;
    const next = rate - value / slope;
    if (!Number.isFinite(next) || next <= -1) return null;
    if (Math.abs(next - rate) < 1e-9) return next;
    rate = next;
  }
  return null;
}

function bisectionIrr(flows: readonly number[]): number | null {
  let low = -0.9999;
  let high = 1;
  let lowValue = npv(low, flows);
  let highValue = npv(high, flows);
  while (Math.sign(lowValue) === Math.sign(highValue) && high < 1e6) {
    high *= 2;
    highValue = npv(high, flows);
  }
  if (Math.sign(lowValue) === Math.sign(highValue)) return null;
  for (let i = 0; i < 200; i += 1) {
    const mid = (low + high) / 2;
    const midValue = npv(mid, flows);
    if (Math.abs(midValue) < 1e-9 || high - low < 1e-12) return mid;
    if (Math.sign(midValue) === Math.sign(lowValue)) {
      low = mid;
      lowValue = midValue;
    } else {
      high = mid;
    }
  }
  return (low + high) / 2;
}

/**
 * Internal rate of return per period. Null when the flows never change sign
 * (no rate makes NPV zero) or no root is found.
 */
export function irr(flows: readonly number[]): number | null {
  if (!hasSignChange(flows)) return null;
  return newtonIrr(flows) ?? bisectionIrr(flows);
}

/**
 * Years until the running total of `flows` turns ≥ 0, interpolated inside
 * the year it happens. 0 when nothing goes out at the start; null if never.
 */
export function paybackYears(flows: readonly number[]): number | null {
  let running = flows[0] ?? 0;
  if (running >= 0) return 0;
  for (let t = 1; t < flows.length; t += 1) {
    const flow = flows[t] ?? 0;
    const next = running + flow;
    if (next >= 0) {
      return flow > 0 ? t - 1 + -running / flow : t;
    }
    running = next;
  }
  return null;
}

function inflowIssue(inputs: InvestmentInputs): boolean {
  if (inputs.inflowsByYear == null) {
    return inputs.annualInflow == null || !Number.isFinite(inputs.annualInflow);
  }
  const years = inputs.years;
  if (years == null || !inRange(years, 1, INVESTMENT_MAX_YEARS)) return false;
  const count = Math.round(years);
  if (inputs.inflowsByYear.length < count) return true;
  return inputs.inflowsByYear
    .slice(0, count)
    .some((value) => value == null || !Number.isFinite(value));
}

function sensitivityIssues(inputs: InvestmentInputs): InvestmentInputIssue[] {
  const { sensitivityFromPct: from, sensitivityToPct: to } = inputs;
  const steps = inputs.sensitivitySteps;
  const typed = [from, to, steps].filter((value) => value != null).length;
  if (typed === 0) return [];
  if (typed < 3) return ["sensitivity_incomplete"];
  const ok =
    inRange(
      from as number,
      INVESTMENT_GROWTH_MIN_PCT,
      INVESTMENT_GROWTH_MAX_PCT,
    ) &&
    inRange(
      to as number,
      INVESTMENT_GROWTH_MIN_PCT,
      INVESTMENT_GROWTH_MAX_PCT,
    ) &&
    // Equal ends would repeat one growth rate in every row.
    (from as number) < (to as number) &&
    Number.isInteger(steps) &&
    inRange(steps as number, 2, INVESTMENT_SENSITIVITY_MAX_STEPS);
  return ok ? [] : ["sensitivity_out_of_range"];
}

export function validateInvestmentInputs(
  inputs: InvestmentInputs,
): InvestmentInputIssue[] {
  const issues: InvestmentInputIssue[] = [];
  if (!(finite(inputs.investment) > 0)) issues.push("investment_missing");
  if (inflowIssue(inputs)) issues.push("inflow_missing");

  if (inputs.years == null) issues.push("years_missing");
  else if (!inRange(inputs.years, 1, INVESTMENT_MAX_YEARS)) {
    issues.push("years_out_of_range");
  }

  const share = inputs.loanSharePct;
  if (share != null && !inRange(share, 0, 100)) {
    issues.push("loan_share_out_of_range");
  }
  if (share != null && share > 0) {
    if (inputs.loanRatePct == null) issues.push("loan_rate_missing");
    else if (!inRange(inputs.loanRatePct, 0, LOAN_RATE_MAX_PCT)) {
      issues.push("loan_rate_out_of_range");
    }
    if (inputs.loanTermYears == null) issues.push("loan_term_missing");
    else if (!inRange(inputs.loanTermYears, 1, LOAN_MAX_YEARS)) {
      issues.push("loan_term_out_of_range");
    }
  }

  if (
    inputs.bankFeePct != null &&
    !inRange(inputs.bankFeePct, 0, INVESTMENT_BANK_FEE_MAX_PCT)
  ) {
    issues.push("bank_fee_out_of_range");
  }
  if (
    inputs.growthPct != null &&
    !inRange(
      inputs.growthPct,
      INVESTMENT_GROWTH_MIN_PCT,
      INVESTMENT_GROWTH_MAX_PCT,
    )
  ) {
    issues.push("growth_out_of_range");
  }
  if (
    inputs.residualValue != null &&
    !(Number.isFinite(inputs.residualValue) && inputs.residualValue >= 0)
  ) {
    issues.push("residual_out_of_range");
  }

  if (inputs.costOfEquityPct == null) issues.push("cost_of_equity_missing");
  else if (
    !inRange(inputs.costOfEquityPct, 0, INVESTMENT_COST_OF_EQUITY_MAX_PCT)
  ) {
    issues.push("cost_of_equity_out_of_range");
  }
  if (inputs.taxRatePct != null && !inRange(inputs.taxRatePct, 0, 100)) {
    issues.push("tax_rate_out_of_range");
  }
  issues.push(...sensitivityIssues(inputs));
  return issues;
}

type Financing = {
  loanAmount: number;
  equity: number;
  bankFee: number;
  monthlyPayment: number;
  totalInterest: number;
  /** Loan payments per year 1..years, incl. the open balance in the last. */
  debtService: number[];
};

function financing(inputs: InvestmentInputs, years: number): Financing {
  const investment = inputs.investment as number;
  const loanAmount = (investment * finite(inputs.loanSharePct)) / 100;
  const equity = investment - loanAmount;
  const bankFee = (loanAmount * finite(inputs.bankFeePct)) / 100;
  const debtService = new Array<number>(years).fill(0);
  if (!(loanAmount > 0)) {
    return {
      loanAmount: 0,
      equity,
      bankFee: 0,
      monthlyPayment: 0,
      totalInterest: 0,
      debtService,
    };
  }

  const rate = loanMonthlyRate(finite(inputs.loanRatePct));
  const termMonths = Math.round(finite(inputs.loanTermYears) * 12);
  const monthlyPayment = annuityPayment(loanAmount, rate, termMonths);
  // Only the months inside the horizon are paid as rates; the rest is repaid
  // at the end of the last year.
  const schedule = loanSchedule(loanAmount, rate, monthlyPayment, years * 12);
  let totalInterest = 0;
  for (const row of schedule.rows) {
    if (row.year <= years) debtService[row.year - 1] = row.payment;
    totalInterest += row.interest;
  }
  const openBalance = schedule.balances[schedule.balances.length - 1] ?? 0;
  debtService[years - 1] = (debtService[years - 1] ?? 0) + openBalance;

  return {
    loanAmount,
    equity,
    bankFee,
    monthlyPayment,
    totalInterest,
    debtService,
  };
}

/**
 * Portal WACC: equity weight × cost of equity + debt weight × loan rate ×
 * (1 − tax). Without a loan it is the cost of equity.
 */
export function investmentWacc(inputs: InvestmentInputs): number {
  const investment = finite(inputs.investment);
  const costOfEquity = finite(inputs.costOfEquityPct) / 100;
  if (!(investment > 0)) return costOfEquity;
  const debtWeight = Math.min(
    1,
    Math.max(0, finite(inputs.loanSharePct) / 100),
  );
  const loanRate = debtWeight > 0 ? finite(inputs.loanRatePct) / 100 : 0;
  const tax = finite(inputs.taxRatePct) / 100;
  return (1 - debtWeight) * costOfEquity + debtWeight * loanRate * (1 - tax);
}

function discountRate(inputs: InvestmentInputs): number {
  return inputs.discountBasis === "wacc"
    ? investmentWacc(inputs)
    : finite(inputs.costOfEquityPct) / 100;
}

/** Your cash flows: year 0 = −(equity + fee), then inflow − loan payments. */
function equityFlows(
  inputs: InvestmentInputs,
  growthPct: number,
  plan: Financing,
  years: number,
): { inflows: number[]; flows: number[] } {
  const growth = growthPct / 100;
  const residual = finite(inputs.residualValue);
  const inflows = [0];
  const flows = [-(plan.equity + plan.bankFee)];
  for (let year = 1; year <= years; year += 1) {
    const base =
      inputs.inflowsByYear != null
        ? finite(inputs.inflowsByYear[year - 1])
        : finite(inputs.annualInflow);
    // Year 1 is the inflow as typed; growth starts in year 2 (as the portal).
    const inflow =
      base * (1 + growth) ** (year - 1) + (year === years ? residual : 0);
    inflows.push(inflow);
    flows.push(inflow - (plan.debtService[year - 1] ?? 0));
  }
  return { inflows, flows };
}

/** NPV and IRR at other inflow growth rates, all else equal. */
export function investmentSensitivity(
  inputs: InvestmentInputs,
  growthPcts: readonly number[],
): InvestmentSensitivityRow[] {
  if (validateInvestmentInputs(inputs).length > 0) return [];
  const years = Math.round(inputs.years as number);
  const plan = financing(inputs, years);
  const rate = discountRate(inputs);
  return growthPcts.map((growthPct) => {
    const { flows } = equityFlows(inputs, growthPct, plan, years);
    return { growthPct, npv: npv(rate, flows), irr: irr(flows) };
  });
}

/**
 * Growth rates for the sensitivity table: the typed range in evenly spaced
 * steps (as the portal), else the typed growth ±1 and ±2 points.
 */
export function investmentSensitivityGrowths(
  inputs: InvestmentInputs,
): number[] {
  const { sensitivityFromPct: from, sensitivityToPct: to } = inputs;
  const steps = inputs.sensitivitySteps;
  if (from != null && to != null && steps != null && steps >= 2) {
    const size = (to - from) / (steps - 1);
    return Array.from({ length: steps }, (_, i) => from + i * size);
  }
  const growth = finite(inputs.growthPct);
  return INVESTMENT_SENSITIVITY_STEPS_PP.map((step) => growth + step).filter(
    (pct) =>
      pct >= INVESTMENT_GROWTH_MIN_PCT && pct <= INVESTMENT_GROWTH_MAX_PCT,
  );
}

export function computeInvestment(inputs: InvestmentInputs): InvestmentResult {
  const issues = validateInvestmentInputs(inputs);
  if (issues.length > 0) return { kind: "incomplete", issues };

  const years = Math.round(inputs.years as number);
  const growthPct = finite(inputs.growthPct);
  const plan = financing(inputs, years);
  const { inflows, flows } = equityFlows(inputs, growthPct, plan, years);
  const rate = discountRate(inputs);

  let cumulative = 0;
  const rows: InvestmentYearRow[] = flows.map((net, year) => {
    cumulative += net;
    return {
      year,
      inflow: inflows[year] ?? 0,
      debtService: year === 0 ? 0 : (plan.debtService[year - 1] ?? 0),
      net,
      cumulative,
    };
  });

  return {
    kind: "ok",
    loanAmount: plan.loanAmount,
    equity: plan.equity,
    bankFee: plan.bankFee,
    monthlyPayment: plan.monthlyPayment,
    totalInterest: plan.totalInterest,
    wacc: investmentWacc(inputs),
    discountRate: rate,
    rows,
    npv: npv(rate, flows),
    irr: irr(flows),
    paybackYears: paybackYears(flows),
    totalNet: cumulative,
    sensitivity: investmentSensitivity(
      inputs,
      investmentSensitivityGrowths(inputs),
    ),
  };
}

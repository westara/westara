/**
 * Loan (Kredit) illustration — pure math, client-safe.
 *
 * Annuity loan: one fixed monthly payment of interest plus repayment. The
 * nominal yearly rate is split into twelve equal monthly rates (Sollzins / 12),
 * the same convention as the old Partner Portal calculator. The captain types
 * the rate; there is no default. Not an offer, not advice.
 */

/** Longest term the calculator accepts, in years. */
export const LOAN_MAX_YEARS = 50;

/** Accepted nominal rate range in percent per year (0 is allowed). */
export const LOAN_RATE_MAX_PCT = 30;

export type LoanMode = "term" | "payment";

export type LoanInputs = {
  /** Loan amount. */
  principal: number | null;
  /** Nominal interest rate in percent per year. */
  ratePct: number | null;
  /** Solve the payment from a term, or the term from a payment. */
  mode: LoanMode;
  /** Term in years (mode "term"). */
  termYears: number | null;
  /** Monthly payment (mode "payment"). */
  monthlyPayment: number | null;
  /** Optional fixed-rate period in years: shows the balance left after it. */
  fixedYears: number | null;
};

export type LoanInputIssue =
  | "principal_missing"
  | "rate_missing"
  | "rate_out_of_range"
  | "term_missing"
  | "term_out_of_range"
  | "payment_missing"
  | "payment_too_low"
  | "fixed_years_out_of_range";

/** One calendar-free loan year: months 1–12, 13–24, … */
export type LoanYearRow = {
  year: number;
  payment: number;
  interest: number;
  repayment: number;
  /** Balance left at the end of this year. */
  balance: number;
};

export type LoanResult =
  | { kind: "incomplete"; issues: LoanInputIssue[] }
  | {
      kind: "ok";
      monthlyPayment: number;
      /** Months until the balance is 0; the last payment may be smaller. */
      months: number;
      totalInterest: number;
      totalPaid: number;
      rows: LoanYearRow[];
      /** Balance left after the fixed-rate period; null without one. */
      balanceAfterFixed: number | null;
      /** Interest paid during the fixed-rate period; null without one. */
      interestDuringFixed: number | null;
    };

/** Balances below half a cent count as paid off. */
const PAID_OFF_EPSILON = 0.005;

function isPositive(value: number | null | undefined): value is number {
  return value != null && Number.isFinite(value) && value > 0;
}

/** Monthly rate from a nominal yearly rate in percent. */
export function loanMonthlyRate(ratePct: number): number {
  return ratePct / 100 / 12;
}

/**
 * Fixed monthly payment that repays `principal` in `months`.
 * A 0 % rate repays in equal parts (the old portal divided 0 by 0 here).
 */
export function annuityPayment(
  principal: number,
  monthlyRate: number,
  months: number,
): number {
  if (!(principal > 0) || !(months > 0)) return 0;
  if (monthlyRate === 0) return principal / months;
  const factor = (1 + monthlyRate) ** months;
  return (principal * monthlyRate * factor) / (factor - 1);
}

/**
 * Months until `payment` repays `principal`. Null when the payment does not
 * even cover the first month's interest (the balance would never fall).
 */
export function loanMonthsForPayment(
  principal: number,
  monthlyRate: number,
  payment: number,
): number | null {
  if (!(principal > 0)) return 0;
  if (!(payment > 0)) return null;
  if (monthlyRate === 0) return Math.ceil(principal / payment - 1e-9);
  if (payment <= principal * monthlyRate) return null;
  const exact =
    -Math.log(1 - (principal * monthlyRate) / payment) /
    Math.log(1 + monthlyRate);
  return Math.ceil(exact - 1e-9);
}

type LoanSchedule = {
  rows: LoanYearRow[];
  months: number;
  totalInterest: number;
  totalPaid: number;
  /** Balance after each month, index 0 = start. */
  balances: number[];
  /** Interest paid up to and including each month, index 0 = 0. */
  interestToDate: number[];
};

/** Month-by-month schedule, summed per loan year. */
export function loanSchedule(
  principal: number,
  monthlyRate: number,
  payment: number,
  maxMonths: number,
): LoanSchedule {
  const rows: LoanYearRow[] = [];
  const balances = [principal];
  const interestToDate = [0];
  let balance = principal;
  let totalInterest = 0;
  let totalPaid = 0;
  let month = 0;
  let row: LoanYearRow | null = null;

  while (balance > PAID_OFF_EPSILON && month < maxMonths) {
    month += 1;
    const interest = balance * monthlyRate;
    const repayment = Math.min(payment - interest, balance);
    const paid = interest + repayment;
    balance = Math.max(0, balance - repayment);
    if (balance <= PAID_OFF_EPSILON) balance = 0;
    totalInterest += interest;
    totalPaid += paid;
    balances.push(balance);
    interestToDate.push(totalInterest);

    const year = Math.ceil(month / 12);
    if (row == null || row.year !== year) {
      row = { year, payment: 0, interest: 0, repayment: 0, balance };
      rows.push(row);
    }
    row.payment += paid;
    row.interest += interest;
    row.repayment += repayment;
    row.balance = balance;
  }

  return {
    rows,
    months: month,
    totalInterest,
    totalPaid,
    balances,
    interestToDate,
  };
}

export function validateLoanInputs(inputs: LoanInputs): LoanInputIssue[] {
  const issues: LoanInputIssue[] = [];
  if (!isPositive(inputs.principal)) issues.push("principal_missing");

  const rate = inputs.ratePct;
  if (rate == null) issues.push("rate_missing");
  else if (!Number.isFinite(rate) || rate < 0 || rate > LOAN_RATE_MAX_PCT) {
    issues.push("rate_out_of_range");
  }

  if (inputs.mode === "term") {
    const years = inputs.termYears;
    if (years == null) issues.push("term_missing");
    else if (!Number.isFinite(years) || years <= 0 || years > LOAN_MAX_YEARS) {
      issues.push("term_out_of_range");
    }
  } else if (!isPositive(inputs.monthlyPayment)) {
    issues.push("payment_missing");
  }

  const fixed = inputs.fixedYears;
  if (
    fixed != null &&
    (!Number.isFinite(fixed) ||
      // Under half a month rounds to 0 months: no period to show.
      Math.round(fixed * 12) < 1 ||
      fixed > LOAN_MAX_YEARS)
  ) {
    issues.push("fixed_years_out_of_range");
  }
  return issues;
}

/**
 * Monthly payment, months to payoff, total interest, a yearly schedule and
 * (with a fixed-rate period) the balance left when it ends.
 */
export function computeLoan(inputs: LoanInputs): LoanResult {
  const issues = validateLoanInputs(inputs);
  if (issues.length > 0) return { kind: "incomplete", issues };

  const principal = inputs.principal as number;
  const rate = loanMonthlyRate(inputs.ratePct as number);
  const maxMonths = LOAN_MAX_YEARS * 12;

  let payment: number;
  if (inputs.mode === "term") {
    const months = Math.round((inputs.termYears as number) * 12);
    if (months < 1)
      return { kind: "incomplete", issues: ["term_out_of_range"] };
    payment = annuityPayment(principal, rate, months);
  } else {
    payment = inputs.monthlyPayment as number;
    const months = loanMonthsForPayment(principal, rate, payment);
    if (months == null) {
      return { kind: "incomplete", issues: ["payment_too_low"] };
    }
    if (months > maxMonths) {
      return { kind: "incomplete", issues: ["term_out_of_range"] };
    }
  }

  const schedule = loanSchedule(principal, rate, payment, maxMonths);

  let balanceAfterFixed: number | null = null;
  let interestDuringFixed: number | null = null;
  if (inputs.fixedYears != null) {
    const at = Math.min(
      Math.round(inputs.fixedYears * 12),
      schedule.balances.length - 1,
    );
    balanceAfterFixed = schedule.balances[at] ?? 0;
    interestDuringFixed = schedule.interestToDate[at] ?? 0;
  }

  return {
    kind: "ok",
    monthlyPayment: payment,
    months: schedule.months,
    totalInterest: schedule.totalInterest,
    totalPaid: schedule.totalPaid,
    rows: schedule.rows,
    balanceAfterFixed,
    interestDuringFixed,
  };
}

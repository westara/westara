/**
 * Statement balance integrity ("Statement check" / Auszug-Prüfung).
 *
 * Distinct from:
 * - Actuals "reconcile" (duplicate bank-import vs manual pairs)
 * - Fleet reconcile (logbook vs holdings drift)
 *
 * Identity: opening + Σ signed transactions = closing (± tolerance).
 * Pure, client-safe — used by CAMT/CSV preview today and AIS batches later.
 */

import {
  type BudgetSplitRole,
  budgetTransactionCountsTowardStatement,
} from "@/lib/captain/budget/budget-split-shared";

/** Cent-level tolerance for EUR-style money (and similar 2-decimal currencies). */
export const STATEMENT_INTEGRITY_TOLERANCE = 0.01;

export type StatementIntegrityStatus = "balanced" | "gap" | "unknown";

export type StatementIntegrityUnknownReason =
  | "missing_balances"
  | "partial_balances"
  | "multi_statement"
  | "empty_input"
  | "currency_mismatch";

export type StatementIntegrityInputTx = {
  /** Absolute amount when `flow` is set; ignored when `signedAmount` is provided. */
  amount?: number;
  flow?: "expense" | "income";
  /**
   * Prefer when available: income positive, expense/debit negative.
   * Takes precedence over amount + flow.
   */
  signedAmount?: number;
  /** Optional booking date (YYYY-MM-DD). Reserved for period filters; not required for math. */
  bookingDate?: string;
  /** Stored Actuals only: legs never enter statement Σ. File preview omits this. */
  splitRole?: BudgetSplitRole | null;
};

export type StatementIntegrityInput = {
  opening: number | null | undefined;
  closing: number | null | undefined;
  transactions: readonly StatementIntegrityInputTx[];
  /** When true (e.g. multi-account CAMT ZIP), skip single-period identity. */
  multiStatement?: boolean;
  /**
   * Statement currency (e.g. EUR). When provided with `transactionCurrencies`,
   * a mismatch yields `unknown` rather than a false gap.
   */
  currency?: string | null;
  /** Distinct currencies found on parsed rows (optional). */
  transactionCurrencies?: readonly string[] | null;
};

export type StatementIntegrityResult = {
  status: StatementIntegrityStatus;
  /** closing − expectedClose. 0 when balanced or unknown. */
  delta: number;
  /** opening + signed sum, when opening is known. */
  expectedClose: number | null;
  opening: number | null;
  closing: number | null;
  signedTxSum: number;
  txCount: number;
  currency: string | null;
  reason?: StatementIntegrityUnknownReason;
};

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** Round half-away-from-zero to 2 decimal places (cent money). */
export function roundStatementMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function signedAmountFromTx(tx: StatementIntegrityInputTx): number {
  if (isFiniteNumber(tx.signedAmount)) {
    return tx.signedAmount;
  }
  const amount = isFiniteNumber(tx.amount) ? Math.abs(tx.amount) : 0;
  if (tx.flow === "income") return amount;
  if (tx.flow === "expense") return -amount;
  // Bare amount without flow: treat as already signed
  return isFiniteNumber(tx.amount) ? tx.amount : 0;
}

function normalizeCurrency(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  const c = raw.trim().toUpperCase();
  return c.length > 0 ? c : null;
}

/**
 * Compute statement balance integrity.
 *
 * - `balanced` when |closing − (opening + Σ signed)| ≤ tolerance
 * - `gap` when both balances present and delta exceeds tolerance
 * - `unknown` when balances missing/partial, multi-statement, or currency mismatch
 *
 * Never throws; safe for empty transaction lists (opening should equal closing).
 */
export function computeStatementIntegrity(
  input: StatementIntegrityInput,
): StatementIntegrityResult {
  const currency = normalizeCurrency(input.currency ?? null);
  const txs = (input.transactions ?? []).filter((tx) =>
    budgetTransactionCountsTowardStatement(tx),
  );
  const signedTxSum = roundStatementMoney(
    txs.reduce((sum, tx) => sum + signedAmountFromTx(tx), 0),
  );
  const txCount = txs.length;

  const base = {
    signedTxSum,
    txCount,
    currency,
  };

  if (input.multiStatement) {
    return {
      status: "unknown",
      delta: 0,
      expectedClose: null,
      opening: isFiniteNumber(input.opening) ? input.opening : null,
      closing: isFiniteNumber(input.closing) ? input.closing : null,
      reason: "multi_statement",
      ...base,
    };
  }

  const txCurrencies = (input.transactionCurrencies ?? [])
    .map((c) => normalizeCurrency(c))
    .filter((c): c is string => c != null);
  const uniqueTxCcy = [...new Set(txCurrencies)];
  // Mixed line currencies, or statement ccy vs lines — never treat as balanced.
  if (
    uniqueTxCcy.length > 1 ||
    (currency &&
      uniqueTxCcy.length > 0 &&
      uniqueTxCcy.some((c) => c !== currency))
  ) {
    const soleTx = uniqueTxCcy.length === 1 ? uniqueTxCcy[0] : undefined;
    return {
      status: "unknown",
      delta: 0,
      expectedClose: null,
      opening: isFiniteNumber(input.opening) ? input.opening : null,
      closing: isFiniteNumber(input.closing) ? input.closing : null,
      reason: "currency_mismatch",
      currency: currency ?? soleTx ?? null,
      signedTxSum,
      txCount,
    };
  }
  // When statement ccy omitted but all lines share one code, adopt it for callers
  // (Fleet cash eligibility reads integrity.currency).
  const soleTxCcy = uniqueTxCcy.length === 1 ? uniqueTxCcy[0] : undefined;
  const resolvedCurrency = currency ?? soleTxCcy ?? null;
  const baseWithCcy = { ...base, currency: resolvedCurrency };

  const hasOpening = isFiniteNumber(input.opening);
  const hasClosing = isFiniteNumber(input.closing);

  if (!hasOpening && !hasClosing) {
    return {
      status: "unknown",
      delta: 0,
      expectedClose: null,
      opening: null,
      closing: null,
      reason:
        txCount === 0 && !hasOpening && !hasClosing
          ? "empty_input"
          : "missing_balances",
      ...baseWithCcy,
    };
  }

  if (!hasOpening || !hasClosing) {
    const opening = hasOpening ? (input.opening as number) : null;
    const closing = hasClosing ? (input.closing as number) : null;
    return {
      status: "unknown",
      delta: 0,
      expectedClose:
        opening != null ? roundStatementMoney(opening + signedTxSum) : null,
      opening,
      closing,
      reason: "partial_balances",
      ...baseWithCcy,
    };
  }

  const opening = input.opening as number;
  const closing = input.closing as number;
  const expectedClose = roundStatementMoney(opening + signedTxSum);
  const delta = roundStatementMoney(closing - expectedClose);

  if (Math.abs(delta) <= STATEMENT_INTEGRITY_TOLERANCE) {
    return {
      status: "balanced",
      delta: 0,
      expectedClose,
      opening,
      closing,
      ...baseWithCcy,
    };
  }

  return {
    status: "gap",
    delta,
    expectedClose,
    opening,
    closing,
    ...baseWithCcy,
  };
}

/**
 * Map ParsedBankTransaction-like rows (amount + flow) into integrity input txs.
 */
export function statementIntegrityTxsFromBankRows(
  rows: readonly {
    amount: number;
    flow: "expense" | "income";
    date?: string;
    currency?: string;
  }[],
): {
  transactions: StatementIntegrityInputTx[];
  transactionCurrencies: string[];
} {
  const transactions: StatementIntegrityInputTx[] = rows.map((r) => ({
    amount: r.amount,
    flow: r.flow,
    bookingDate: r.date,
  }));
  const transactionCurrencies = rows
    .map((r) => r.currency)
    .filter((c): c is string => typeof c === "string" && c.trim().length > 0);
  return { transactions, transactionCurrencies };
}

/**
 * Import balance parity: does the account balance Westara shows after a
 * bank-statement save equal the statement's closing balance?
 *
 * The Auszug-Prüfung (budget-statement-integrity-shared) only checks the
 * file against itself: opening + Σ all file rows = closing. It never looks at
 * what was saved or at the balance Westara derives from it. The shown balance
 * of a manual Giro is the cash opening snapshot + bookings dated strictly
 * AFTER that snapshot (loadCashWalletBalances). A saved booking dated on or
 * before the snapshot date is listed but moves no balance. This module is the
 * missing second check. Pure, client-safe.
 */

import {
  roundStatementMoney,
  STATEMENT_INTEGRITY_TOLERANCE,
  type StatementIntegrityStatus,
} from "@/lib/captain/budget/budget-statement-integrity-shared";

export type ImportBalanceParityUnknownReason =
  | "no_statement"
  | "no_closing"
  | "no_period_end"
  | "multi_statement"
  | "currency_mismatch"
  | "not_manual_cash"
  | "before_opening"
  | "later_bookings";

export type ImportBalanceParityRow = {
  date: string;
  flow: "expense" | "income";
  amount: number | string;
  splitRole?: string | null;
};

export type ImportBalanceParityInput = {
  /** Statement closing balance (file or manual entry). */
  closing: number | null | undefined;
  /** Statement period end (YYYY-MM-DD). */
  periodEnd: string | null | undefined;
  currency?: string | null;
  multiStatement?: boolean;
  /** False for connected / non-cash / non-EUR accounts: balance is not ours. */
  manualCash: boolean;
  /** Balance Westara shows for the account after the save. */
  westaraBalance: number | null | undefined;
  /** Latest booking date on the account after the save. */
  latestBookingDate: string | null | undefined;
  /** Canonical EUR cash opening date of the account (null: none). */
  openingAsOf: string | null | undefined;
  /** Rows this save created. */
  createdRows: readonly ImportBalanceParityRow[];
};

export type ImportBalanceParityResult = {
  status: "match" | "gap" | "unknown";
  /** westaraBalance − closing. Positive: Westara shows more than the bank. */
  delta: number;
  westaraBalance: number | null;
  bankClosing: number | null;
  asOfDate: string | null;
  reason?: ImportBalanceParityUnknownReason;
  /**
   * Created rows the balance ignores because they are dated on or before the
   * cash opening snapshot. Signed: income +, expense −.
   */
  beforeOpening: { count: number; sum: number };
  openingAsOf: string | null;
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isoOrNull(value: string | null | undefined): string | null {
  const v = value?.trim().slice(0, 10) ?? "";
  return ISO_DATE.test(v) ? v : null;
}

/**
 * Created rows whose date is on or before the opening snapshot: saved and
 * listed, but outside the shown balance. Split legs never count anyway.
 */
export function importRowsBeforeCashOpening(
  rows: readonly ImportBalanceParityRow[],
  openingAsOf: string | null | undefined,
): { count: number; sum: number } {
  const opening = isoOrNull(openingAsOf);
  if (!opening) return { count: 0, sum: 0 };
  let count = 0;
  let sum = 0;
  for (const row of rows) {
    if (row.splitRole === "leg") continue;
    const date = isoOrNull(row.date);
    if (!date || date > opening) continue;
    const amount = Math.abs(Number(row.amount));
    if (!Number.isFinite(amount)) continue;
    count += 1;
    sum += row.flow === "income" ? amount : -amount;
  }
  return { count, sum: roundStatementMoney(sum) };
}

export function computeImportBalanceParity(
  input: ImportBalanceParityInput,
): ImportBalanceParityResult {
  const openingAsOf = isoOrNull(input.openingAsOf);
  const periodEnd = isoOrNull(input.periodEnd);
  const base = {
    westaraBalance: finite(input.westaraBalance) ? input.westaraBalance : null,
    bankClosing: finite(input.closing) ? input.closing : null,
    asOfDate: periodEnd,
    // Not a manual cash balance: no row sits "outside" a balance we own.
    beforeOpening: importRowsBeforeCashOpening(
      input.createdRows,
      input.manualCash ? openingAsOf : null,
    ),
    openingAsOf,
  };
  const unknown = (
    reason: ImportBalanceParityUnknownReason,
  ): ImportBalanceParityResult => ({
    status: "unknown",
    delta: 0,
    reason,
    ...base,
  });

  if (input.multiStatement) return unknown("multi_statement");
  if (!input.manualCash) return unknown("not_manual_cash");
  const ccy = input.currency?.trim().toUpperCase();
  if (ccy && ccy !== "EUR") return unknown("currency_mismatch");
  if (!finite(input.closing)) return unknown("no_closing");
  if (!periodEnd) return unknown("no_period_end");
  // The shown balance starts after this statement ended: an old closing says
  // nothing about it.
  if (openingAsOf && periodEnd < openingAsOf) return unknown("before_opening");
  if (!finite(input.westaraBalance)) return unknown("no_statement");
  // A booking after the statement end legitimately moves Westara past the bank.
  const latest = isoOrNull(input.latestBookingDate);
  if (latest && latest > periodEnd) return unknown("later_bookings");

  const delta = roundStatementMoney(input.westaraBalance - input.closing);
  return {
    status: Math.abs(delta) <= STATEMENT_INTEGRITY_TOLERANCE ? "match" : "gap",
    delta: Math.abs(delta) <= STATEMENT_INTEGRITY_TOLERANCE ? 0 : delta,
    ...base,
  };
}

/**
 * Delta (closing − what Westara shows, the statement convention) the stored
 * and shown statement check must turn into a gap, or null: the file check
 * stands. A parity gap wins. Without a comparison (unknown: a later booking,
 * …) rows this save dated on or before the cash opening are still listed but
 * provably outside the shown balance, so the check is a gap of their signed
 * net, never "balanced". A match keeps the file check: the snapshot already
 * holds those rows (backfill).
 *
 * Two saves have no "balanced" to take back, only history to list: a file that
 * could not be checked itself (no balances, several statements), and a
 * statement that ended before the opening day.
 */
export function importParityStatementGapDelta(
  parity:
    | (Pick<ImportBalanceParityResult, "status" | "delta" | "reason"> & {
        beforeOpening?: ImportBalanceParityResult["beforeOpening"];
      })
    | null
    | undefined,
  fileStatus: StatementIntegrityStatus | null | undefined,
): number | null {
  if (!parity) return null;
  if (parity.status === "gap") return roundStatementMoney(-parity.delta);
  if (fileStatus == null || fileStatus === "unknown") return null;
  if (parity.reason === "before_opening") return null;
  const before = parity.beforeOpening;
  if (
    parity.status === "unknown" &&
    before != null &&
    before.count > 0 &&
    Math.abs(before.sum) > STATEMENT_INTEGRITY_TOLERANCE
  ) {
    return roundStatementMoney(before.sum);
  }
  return null;
}

/**
 * The statement check after a save. The file check alone ("Stimmt") says
 * nothing about the saved rows. When the balance Westara shows differs from
 * the closing, or saved rows sit outside it ({@link importParityStatementGapDelta}),
 * the check is a gap. `delta` keeps the statement convention
 * (closing − what Westara shows), so a Westara balance too high is negative.
 */
export function statementCheckAfterSave(
  file: { status: StatementIntegrityStatus; delta: number } | null | undefined,
  parity: Parameters<typeof importParityStatementGapDelta>[0],
): { status: StatementIntegrityStatus | null; delta: number } {
  const gapDelta = importParityStatementGapDelta(parity, file?.status);
  if (gapDelta != null) return { status: "gap", delta: gapDelta };
  return { status: file?.status ?? null, delta: file?.delta ?? 0 };
}

/**
 * What the import sheet shows once the bookings are saved: the balance that
 * now holds for the account, or the question for it. Pure model, no copy.
 */

import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import type { BankImportCreatedTotals } from "@/lib/captain/ai/bank-csv-persist-shared";
import type { BankCsvPrintedBalance } from "@/lib/captain/ai/bank-csv-printed-balance-shared";
import type { StatementIntegrityStatus } from "@/lib/captain/budget/budget-statement-integrity-shared";
import type { ContractScanSummary } from "@/lib/captain/contracts/contracts-scan-shared";
import type { CashSnapshotUndoBody } from "@/lib/captain/import/cash-snapshot-undo-shared";

export type BankImportDatedBalance = { amount: number; asOfDate: string };

export type BankImportFailedBalance = BankImportDatedBalance & {
  error: string;
  /** Goes along on a retry, so a card file is still refused on a Giro. */
  statementIban: string | null;
};

/** Why a stored balance stayed although a file was read. */
export type BankImportKeptReason =
  | { kind: "file_older"; days: number }
  | { kind: "same" }
  | { kind: "file_differs"; amount: number }
  | { kind: "computed"; openingAsOf: string };

export type BankImportSavedBalance =
  | {
      kind: "from_file";
      amount: number;
      asOfDate: string;
      /** Back to the balance this one replaced. Null when there was none. */
      undo: Omit<CashSnapshotUndoBody, "expected"> | null;
    }
  | { kind: "entered"; amount: number; asOfDate: string }
  | {
      kind: "kept";
      amount: number;
      asOfDate: string;
      reason: BankImportKeptReason | null;
    }
  /** Bookings, no balance: ask for it. */
  | { kind: "missing"; fileHadBalance: boolean }
  | ({ kind: "failed" } & BankImportFailedBalance)
  /** The bank, a card or another currency keeps the balance. Nothing to ask. */
  | { kind: "none" };

type SavedAccount = Pick<
  AccountSettingsRow,
  "balanceMissing" | "balanceAsOf" | "cashOpeningAsOf" | "nativeCashBalance"
>;

function cents(value: number): number {
  return Math.round(value * 100);
}

function daysBetween(fromIso: string, toIso: string): number {
  return Math.round(
    (Date.parse(`${toIso}T12:00:00Z`) - Date.parse(`${fromIso}T12:00:00Z`)) /
      86_400_000,
  );
}

function keptReason(
  account: SavedAccount,
  stored: BankImportDatedBalance,
  file: BankImportDatedBalance | null,
): BankImportKeptReason | null {
  if (file) {
    if (file.asOfDate < stored.asOfDate) {
      return {
        kind: "file_older",
        days: daysBetween(file.asOfDate, stored.asOfDate),
      };
    }
    return file.asOfDate === stored.asOfDate &&
      cents(file.amount) === cents(stored.amount)
      ? { kind: "same" }
      : { kind: "file_differs", amount: file.amount };
  }
  const opening = account.cashOpeningAsOf;
  return opening && opening < stored.asOfDate
    ? { kind: "computed", openingAsOf: opening }
    : null;
}

/**
 * The balance line after a save. A balance taken from the file wins, then a
 * failed write, then what the account says now.
 */
export function bankImportSavedBalance(input: {
  /** Account as the server sees it after the save. Null: could not be read. */
  account: SavedAccount | null;
  /** Balance the file carried, whether or not it was used. */
  file: BankImportDatedBalance | null;
  taken?: {
    accountId: string;
    amount: number;
    asOfDate: string;
    previous?: CashSnapshotUndoBody["previous"];
    undoToken?: string;
  } | null;
  failed?: BankImportFailedBalance | null;
}): BankImportSavedBalance {
  const { account, taken, failed } = input;
  if (taken) {
    return {
      kind: "from_file",
      amount: taken.amount,
      asOfDate: taken.asOfDate,
      undo:
        taken.previous && taken.undoToken
          ? {
              accountId: taken.accountId,
              token: taken.undoToken,
              previous: taken.previous,
            }
          : null,
    };
  }
  if (failed) return { kind: "failed", ...failed };
  if (!account) return { kind: "none" };
  if (account.balanceMissing) {
    return { kind: "missing", fileHadBalance: input.file != null };
  }
  if (!account.balanceAsOf || account.nativeCashBalance == null) {
    return { kind: "none" };
  }
  const stored = {
    amount: account.nativeCashBalance,
    asOfDate: account.balanceAsOf,
  };
  return {
    kind: "kept",
    ...stored,
    reason: keptReason(account, stored, input.file),
  };
}

export type BankImportSaved = {
  accountId: string | null;
  accountName: string | null;
  /** Bank on the badge ("DKB"). Null for a file without a known bank. */
  bankLabel: string | null;
  /** Days of the saved bookings. Null when nothing was sent. */
  period: { from: string; to: string } | null;
  /** The save was for the balance alone. */
  cashOnly: boolean;
  created: number;
  expenseCount: number;
  incomeCount: number;
  totals: BankImportCreatedTotals;
  skipped: number;
  updated: number;
  replaced: number;
  linked: number;
  unreadable: number;
  failed: number;
  starterRules: number;
  integrity: { status: StatementIntegrityStatus | null; delta: number } | null;
  balance: BankImportSavedBalance;
  /** The balance was left out because some bookings could not be saved. */
  balanceBlocked: boolean;
  /** Where "show bookings" leads. Null: no bookings of this import. */
  bookingsHref: string | null;
  /**
   * What the look for contracts left behind. It runs after the save, so it
   * arrives later. Missing: not looked for, not done yet, or it failed.
   */
  contracts?: ContractScanSummary;
};

/**
 * The balance a CSV carries for the takeover on save. The statement closing
 * (CAMT, or both fields filled in) goes first: it is checked against the rows.
 */
export function bankImportPrintedBalance(
  summary: {
    printedBalance?: BankCsvPrintedBalance | null;
    multiStatement?: boolean;
  } | null,
  statementClosing: number | null | undefined,
): BankCsvPrintedBalance | null {
  if (statementClosing != null || summary?.multiStatement) return null;
  return summary?.printedBalance ?? null;
}

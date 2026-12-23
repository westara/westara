import {
  bankCsvImportHashLookupKeys,
  isBankCsvLegacyContentHash,
} from "@/lib/captain/ai/bank-csv-types-shared";
import {
  type BudgetSplitRole,
  budgetTransactionOccupiesImportSkipSlot,
} from "@/lib/captain/budget/budget-split-shared";

/**
 * What this file line will do on save.
 * `save` includes a Replace refresh of bank text already stored.
 */
export type BankCsvImportRowMark =
  | "save"
  | "skip_spending"
  | "skip_income"
  | "skip_transfer"
  | "skip_date"
  | "skip_amount"
  | "skip_duplicate"
  | "skip_open_banking"
  | "skip_visible_row";

/** Matched existing (or earlier in-file) record shown in the row skip reason. */
export type BankCsvImportRowSkipMatch = {
  date: string;
  amount: number;
};

export type BankCsvImportRowPlanItem = {
  mark: BankCsvImportRowMark;
  match?: BankCsvImportRowSkipMatch;
};

/** i18n key under `table.rowSkip`. Exhaustive so a new mark cannot fall through. */
export function bankCsvRowSkipMessageKey(
  mark: Exclude<BankCsvImportRowMark, "save">,
):
  | "spending"
  | "income"
  | "transfer"
  | "date"
  | "amount"
  | "duplicate"
  | "openBanking"
  | "visibleRow" {
  switch (mark) {
    case "skip_spending":
      return "spending";
    case "skip_income":
      return "income";
    case "skip_transfer":
      return "transfer";
    case "skip_date":
      return "date";
    case "skip_amount":
      return "amount";
    case "skip_duplicate":
      return "duplicate";
    case "skip_open_banking":
      return "openBanking";
    case "skip_visible_row":
      return "visibleRow";
    default: {
      const unreachable: never = mark;
      return unreachable;
    }
  }
}

export type BankCsvSkipMatchExistingLike = {
  date: string;
  importHash: string | null;
  accountId?: string | null;
  amount?: number;
  splitRole?: BudgetSplitRole | null;
  linkedImportHash?: string | null;
};

function skipMatchFromExisting(
  row: Pick<BankCsvSkipMatchExistingLike, "date" | "amount">,
): BankCsvImportRowSkipMatch {
  return {
    date: row.date,
    amount:
      typeof row.amount === "number" && Number.isFinite(row.amount)
        ? Math.abs(row.amount)
        : Number.NaN,
  };
}

export function resolveBankCsvSkipMatch(
  candidate: BankCsvImportRowSkipMatch | undefined,
  fallback: { date: string; amount: number },
): BankCsvImportRowSkipMatch {
  const date = candidate?.date?.trim() || fallback.date;
  const amount =
    candidate && Number.isFinite(candidate.amount)
      ? Math.abs(candidate.amount)
      : Math.abs(fallback.amount);
  return { date, amount };
}

export function indexBankCsvImpactLedger(
  existing: readonly BankCsvSkipMatchExistingLike[],
  accountId: string,
): {
  storedHashes: Set<string>;
  legacyOnAccount: Set<string>;
  byHash: Map<string, BankCsvImportRowSkipMatch>;
  byLegacy: Map<string, BankCsvImportRowSkipMatch>;
  byLinkedHash: Map<string, BankCsvImportRowSkipMatch>;
} {
  const storedHashes = new Set<string>();
  const legacyOnAccount = new Set<string>();
  const byHash = new Map<string, BankCsvImportRowSkipMatch>();
  const byLegacy = new Map<string, BankCsvImportRowSkipMatch>();
  const byLinkedHash = new Map<string, BankCsvImportRowSkipMatch>();
  for (const row of existing) {
    const linked = row.linkedImportHash?.trim();
    if (linked && (!accountId || (row.accountId?.trim() || "") === accountId)) {
      for (const key of bankCsvImportHashLookupKeys(linked)) {
        if (!byLinkedHash.has(key)) {
          byLinkedHash.set(key, skipMatchFromExisting(row));
        }
      }
    }
    if (!row.importHash) continue;
    storedHashes.add(row.importHash);
    if (!byHash.has(row.importHash)) {
      byHash.set(row.importHash, skipMatchFromExisting(row));
    }
    if (!budgetTransactionOccupiesImportSkipSlot(row)) continue;
    if (
      accountId &&
      (row.accountId?.trim() || "") === accountId &&
      isBankCsvLegacyContentHash(row.importHash)
    ) {
      legacyOnAccount.add(row.importHash);
      if (!byLegacy.has(row.importHash)) {
        byLegacy.set(row.importHash, skipMatchFromExisting(row));
      }
    }
  }
  return { storedHashes, legacyOnAccount, byHash, byLegacy, byLinkedHash };
}

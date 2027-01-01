/** Client-safe helpers to persist bank CSV rows into budget_transactions + rollup. */

import {
  BANK_CSV_SLOT_MATCH_TEXT_MAX,
  type BankCsvSaveOptions,
  type BankCsvTransactionRow,
  bankCsvImportKeyCandidates,
  buildBankCsvSavePlan,
  formatBankCsvSavePlanSummary,
} from "@/lib/captain/ai/bank-csv-shared";

export {
  type BankCsvReplaceExistingRow,
  bankCsvReplaceOrphanIds,
} from "@/lib/captain/ai/bank-csv-types-shared";

import {
  isBudgetAccountTransferCategory,
  isUncategorizedBudgetCategory,
} from "@/lib/captain/budget/budget-categories-shared";
import type { ImportBalanceParityResult } from "@/lib/captain/budget/budget-import-balance-parity-shared";
import type {
  AccountStatementRow,
  BankImportStatementEnvelope,
} from "@/lib/captain/budget/budget-statement-shared";
import { hasBudgetTransactionAccountId } from "@/lib/captain/budget/budget-transaction-account-shared";
import { bulkCreateBudgetTransactionsClient } from "@/lib/captain/budget/budget-transactions-client-shared";
import type { BudgetTransactionCreateInput } from "@/lib/captain/budget/budget-transactions-shared";
import { isCardPaymentProcessor } from "@/lib/captain/budget/derive-card-merchant-shared";
import { parseGermanDateInput } from "@/lib/captain/core/date-input-shared";

/** Flow counts of rows the save actually created. Parts sum to `rows.length`. */
export function countBankImportCreatedFlows(
  rows: readonly { flow?: string | null }[],
): { expenseCount: number; incomeCount: number } {
  let expenseCount = 0;
  let incomeCount = 0;
  for (const row of rows) {
    if (row.flow === "income") incomeCount += 1;
    else if (row.flow === "expense") expenseCount += 1;
  }
  return { expenseCount, incomeCount };
}

export type BankImportCreatedTotals = {
  expenseTotal: number;
  incomeTotal: number;
  /** Saved rows with a category other than "not assigned". */
  categorizedCount: number;
};

/** Sums and assigned rows of what was really saved. Cents, so sums stay exact. */
export function sumBankImportCreatedRows(
  rows: readonly {
    flow?: string | null;
    amount?: number | string | null;
    category?: string | null;
  }[],
): BankImportCreatedTotals {
  let expenseCents = 0;
  let incomeCents = 0;
  let categorizedCount = 0;
  for (const row of rows) {
    const cents = Math.round(Math.abs(Number(row.amount)) * 100);
    if (Number.isFinite(cents)) {
      if (row.flow === "income") incomeCents += cents;
      else if (row.flow === "expense") expenseCents += cents;
    }
    const category = row.category?.trim();
    if (category && !isUncategorizedBudgetCategory(category)) {
      categorizedCount += 1;
    }
  }
  return {
    expenseTotal: expenseCents / 100,
    incomeTotal: incomeCents / 100,
    categorizedCount,
  };
}

export type BankCsvPersistResult = {
  created: number;
  updated: number;
  skipped: number;
  /** Prior bank-import lines removed when mergeMode is replace. */
  replaced: number;
  /** Holen/manual rows linked to one skipped bank line (F7b). */
  linked: number;
  /** Rows that failed date or amount conversion. Not "already there". */
  conversionFailed: number;
  /** Inserts that failed for a reason other than "already there". */
  failed: number;
  monthCount: number;
  expenseLineCount: number;
  incomeLineCount: number;
  summary: string;
  /** IDs of newly created budget_transactions (for Autopilot suggest). */
  createdIds: string[];
  /** Sums over the created rows. Absent when nothing was sent. */
  createdTotals?: BankImportCreatedTotals;
  /** Persisted Statement check row when envelope was provided. */
  statement: AccountStatementRow | null;
  /** Autopilot starter rules inserted on first bank path. */
  starterRulesCreated: number;
  /** Westara balance vs statement closing after the save (second check). */
  balanceParity?: ImportBalanceParityResult | null;
};

export type BankCsvPersistMeta = {
  /** Resolved import-run label (custom or date-time default). Applied to every line. */
  importNote: string;
  /** Optional Captain account for this import batch. */
  accountId?: string | null;
};

function bankCsvRowToTransaction(
  row: BankCsvTransactionRow,
  meta: BankCsvPersistMeta,
): BudgetTransactionCreateInput | null {
  let date = row.date?.trim() ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    const iso = parseGermanDateInput(date);
    if (iso) {
      date = iso;
    } else {
      return null;
    }
  }
  if (!Number.isFinite(row.amount) || row.amount <= 0) return null;
  const accountId = meta.accountId?.trim() ?? "";
  if (!hasBudgetTransactionAccountId(accountId)) return null;
  const payee = row.description?.trim().slice(0, 256) ?? "";
  const hashDescription = (row.hashDescription || "").trim();
  const keys = bankCsvImportKeyCandidates({
    date,
    amount: row.amount,
    description: hashDescription || row.description || "",
    flow: row.flow,
    ref: row.ref,
    refSource: row.refSource,
    occurrence: row.occurrence,
    accountKeyScope: accountId,
  });
  const payeeTitle = payee.split("\n")[0]?.trim() ?? "";
  // Parser already inverted processor → shop; freeze the raw counterpart.
  const bankPayee =
    hashDescription &&
    isCardPaymentProcessor(hashDescription) &&
    payeeTitle.toLowerCase() !== hashDescription.toLowerCase()
      ? hashDescription.slice(0, 256)
      : null;
  return {
    date,
    payee,
    bankPayee,
    amount: row.amount,
    flow: row.flow,
    category: row.category,
    accountId,
    importHash: keys.primary,
    legacyImportHash: keys.legacyClaim,
    importNote: meta.importNote,
    cleared: false,
    // Full booking text: card window match (C-1), and what the row stores.
    ...(row.slotMatchText?.trim()
      ? {
          slotMatchText: row.slotMatchText
            .trim()
            .slice(0, BANK_CSV_SLOT_MATCH_TEXT_MAX),
        }
      : {}),
  };
}

export async function persistBankCsvToBudget(
  rows: BankCsvTransactionRow[],
  options: BankCsvSaveOptions,
  statement?: BankImportStatementEnvelope | null,
  meta?: Partial<BankCsvPersistMeta> | null,
): Promise<BankCsvPersistResult> {
  const plan = buildBankCsvSavePlan(rows, options);

  const candidates = rows.filter((row) => {
    if (row.flow === "expense" && !options.includeExpenses) return false;
    if (row.flow === "income" && !options.includeIncome) return false;
    if (
      options.excludeAccountTransfers &&
      isBudgetAccountTransferCategory(row.category)
    ) {
      return false;
    }
    return true;
  });

  const importNote = meta?.importNote?.trim() || null;
  const accountId = meta?.accountId?.trim() || null;
  if (!hasBudgetTransactionAccountId(accountId)) {
    throw new Error("ACCOUNT_REQUIRED");
  }
  // Callers should pass a resolved label; keep a safe empty fallback only if omitted.
  const rowMeta: BankCsvPersistMeta = {
    importNote: importNote ?? "",
    accountId,
  };

  const transactions = candidates
    .map((row) => bankCsvRowToTransaction(row, rowMeta))
    .filter((tx): tx is BudgetTransactionCreateInput => tx != null)
    .map((tx) =>
      // Never write empty importNote when label was omitted — leave null for legacy.
      tx.importNote === "" ? { ...tx, importNote: null } : tx,
    );

  const conversionFailed = candidates.length - transactions.length;

  if (transactions.length === 0) {
    // Period skips with a bad date are conversion failures, not duplicates.
    const planSkipped = plan.skippedExpenseCount + plan.skippedIncomeCount;
    return {
      created: 0,
      updated: 0,
      skipped: Math.max(0, planSkipped - conversionFailed),
      replaced: 0,
      linked: 0,
      conversionFailed,
      failed: 0,
      monthCount: 0,
      expenseLineCount: 0,
      incomeLineCount: 0,
      summary: formatBankCsvSavePlanSummary(plan),
      createdIds: [],
      statement: null,
      starterRulesCreated: 0,
    };
  }

  // Always create first — never delete before a successful write.
  // Statement envelope (when present) creates account_statements + links txs.
  const statementPayload =
    statement != null
      ? {
          ...statement,
          accountId: accountId ?? statement.accountId ?? null,
        }
      : undefined;
  const outcome = await bulkCreateBudgetTransactionsClient(transactions, {
    statement: statementPayload,
    replaceFileImport: options.mergeMode === "replace",
  });
  const replaced = outcome.replaced;

  const monthCount = new Set(
    transactions.map((tx) => tx.date.slice(0, 7)).filter(Boolean),
  ).size;
  // Category-month groups (and the pre-dedupe send list) do not equal Hinzu.
  const createdFlows = countBankImportCreatedFlows(outcome.rows);

  const replaceNote =
    replaced > 0 ? ` · replaced ${replaced} prior import line(s)` : "";

  return {
    created: outcome.created,
    updated: outcome.refreshed ?? 0,
    skipped: outcome.skipped,
    failed: outcome.failed ?? 0,
    replaced,
    linked: outcome.linked ?? 0,
    conversionFailed,
    monthCount,
    expenseLineCount: createdFlows.expenseCount,
    incomeLineCount: createdFlows.incomeCount,
    createdTotals: sumBankImportCreatedRows(outcome.rows),
    summary: `${formatBankCsvSavePlanSummary(plan)} · ${outcome.created} line-items saved${replaceNote}`,
    createdIds: outcome.rows.map((row) => row.id),
    statement: outcome.statement,
    starterRulesCreated: outcome.starterRulesCreated,
    balanceParity: outcome.balanceParity,
  };
}

/** Bank CSV period grouping, save plans, and duplicate impact. */

import {
  type BankCsvImportRowMark,
  type BankCsvImportRowPlanItem,
  type BankCsvImportRowSkipMatch,
  bankCsvRowSkipMessageKey,
  indexBankCsvImpactLedger,
  resolveBankCsvSkipMatch,
} from "@/lib/captain/ai/bank-csv-skip-match-shared";
import {
  BANK_CSV_MAX_IMPORT_ROWS,
  type BankCsvExpensePeriodGroup,
  type BankCsvRefSource,
  type BankCsvSaveMergeMode,
  type BankCsvSaveOptions,
  type BankCsvSavePlan,
  type BankCsvSavePlanGroup,
  type BankCsvTransactionRow,
  type BankTransactionPeriod,
  bankCsvImportHashLookupKeys,
  bankCsvImportKeyCandidates,
  bankCsvReplaceDeleteHashes,
  bankCsvReplaceKeepHashes,
  collectBankCsvClaimedExistingHashes,
  findStoredBankCsvImportHash,
  isBankCsvImportHash,
  matchBankCsvStoredLine,
} from "@/lib/captain/ai/bank-csv-types-shared";
import { isBankAisImportHash } from "@/lib/captain/bank-ais/bank-ais-shared";
import {
  budgetActualsClaimedCoverTexts,
  budgetActualsLineLookupDates,
  budgetActualsTakeSoftSlotWithCardSlip,
} from "@/lib/captain/budget/budget-actuals-card-date-slot-shared";
import { budgetActualsDropBrokenClearedTwins } from "@/lib/captain/budget/budget-actuals-cleared-twin-shared";
import {
  type BudgetActualsSoftIdentitySlotTally,
  type BudgetActualsSoftSlotUse,
  bankCsvLineCanLinkSlot,
  budgetActualsIncomingSlotText,
  budgetActualsSoftIdentityKey,
  countBudgetActualsLinkableSlots,
  findBankCsvLinkedSlot,
  indexBankCsvLinkedSlots,
  payeeHasTokenOverlap,
  tallyBudgetActualsSoftIdentitySlots,
} from "@/lib/captain/budget/budget-actuals-identity-shared";
import { isBudgetAccountTransferCategory } from "@/lib/captain/budget/budget-categories-shared";
import {
  type BudgetSplitRole,
  budgetTransactionOccupiesImportSkipSlot,
} from "@/lib/captain/budget/budget-split-shared";
import { budgetTransactionIsInboxHidden } from "@/lib/captain/budget/budget-transactions-shared";
import { parseGermanDateInput } from "@/lib/captain/core/date-input-shared";

/** Parse bank export dates (DD.MM.YYYY or ISO) into calendar month. */
export function parseBankTransactionPeriod(
  date: string,
): BankTransactionPeriod | null {
  const trimmed = date.trim();
  if (!trimmed) return null;

  const germanIso = parseGermanDateInput(trimmed);
  if (germanIso) {
    const [year, month] = germanIso.split("-").map(Number);
    if (year && month >= 1 && month <= 12) return { year, month };
  }

  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    if (year && month >= 1 && month <= 12) return { year, month };
  }

  return null;
}

export function deriveBankCsvAnalysisPeriod(
  transactions: { date: string }[],
): BankTransactionPeriod {
  const periods = transactions
    .map((tx) => parseBankTransactionPeriod(tx.date))
    .filter((p): p is BankTransactionPeriod => p != null);
  if (periods.length === 0) {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  }
  return periods.reduce((latest, current) => {
    if (current.year !== latest.year) {
      return current.year > latest.year ? current : latest;
    }
    return current.month > latest.month ? current : latest;
  });
}

export function formatBankTransactionPeriodLabel(
  period: BankTransactionPeriod,
): string {
  const date = new Date(period.year, period.month - 1, 1);
  return date.toLocaleString("en-GB", { month: "short", year: "numeric" });
}

export function summarizeBankCsvSavePeriods(rows: BankCsvTransactionRow[]): {
  periods: (BankTransactionPeriod & { expenseCount: number })[];
  skippedExpenseCount: number;
} {
  const byKey = new Map<
    string,
    BankTransactionPeriod & { expenseCount: number }
  >();
  let skippedExpenseCount = 0;

  for (const row of rows) {
    if (row.flow !== "expense") continue;
    const period = parseBankTransactionPeriod(row.date);
    if (!period) {
      skippedExpenseCount++;
      continue;
    }
    const key = `${period.year}|${period.month}`;
    const existing = byKey.get(key);
    if (existing) {
      existing.expenseCount++;
    } else {
      byKey.set(key, { ...period, expenseCount: 1 });
    }
  }

  const periods = [...byKey.values()].sort((a, b) => {
    if (a.year !== b.year) return a.year - b.year;
    return a.month - b.month;
  });

  return { periods, skippedExpenseCount };
}

function groupBankCsvFlowByPeriod(
  rows: BankCsvTransactionRow[],
  flow: "expense" | "income",
  options?: { excludeAccountTransfers?: boolean },
): {
  groups: BankCsvSavePlanGroup[];
  skippedCount: number;
  excludedTransferCount: number;
} {
  const totals = new Map<string, number>();
  let skippedCount = 0;
  let excludedTransferCount = 0;

  for (const row of rows) {
    if (row.flow !== flow) continue;
    if (
      options?.excludeAccountTransfers &&
      isBudgetAccountTransferCategory(row.category)
    ) {
      excludedTransferCount++;
      continue;
    }
    const period = parseBankTransactionPeriod(row.date);
    if (!period) {
      skippedCount++;
      continue;
    }
    const key = `${period.year}|${period.month}|${row.category}`;
    totals.set(key, (totals.get(key) ?? 0) + row.amount);
  }

  const groups = [...totals.entries()].map(([key, actual]) => {
    const [year, month, category] = key.split("|");
    return {
      year: Number(year),
      month: Number(month),
      category,
      actual: Math.round(actual * 100) / 100,
      flow,
    };
  });

  groups.sort((a, b) => {
    if (a.year !== b.year) return a.year - b.year;
    if (a.month !== b.month) return a.month - b.month;
    if (a.flow !== b.flow) return a.flow.localeCompare(b.flow);
    return a.category.localeCompare(b.category);
  });

  return { groups, skippedCount, excludedTransferCount };
}

export function groupBankCsvExpensesByPeriod(rows: BankCsvTransactionRow[]): {
  groups: BankCsvExpensePeriodGroup[];
  skippedExpenseCount: number;
} {
  const { groups, skippedCount } = groupBankCsvFlowByPeriod(rows, "expense");
  return {
    groups: groups.map(({ flow: _flow, ...group }) => group),
    skippedExpenseCount: skippedCount,
  };
}

export function groupBankCsvIncomeByPeriod(rows: BankCsvTransactionRow[]): {
  groups: BankCsvExpensePeriodGroup[];
  skippedIncomeCount: number;
} {
  const { groups, skippedCount } = groupBankCsvFlowByPeriod(rows, "income");
  return {
    groups: groups.map(({ flow: _flow, ...group }) => group),
    skippedIncomeCount: skippedCount,
  };
}

export function buildBankCsvSavePlan(
  rows: BankCsvTransactionRow[],
  options: Pick<
    BankCsvSaveOptions,
    "includeExpenses" | "includeIncome" | "excludeAccountTransfers"
  >,
): BankCsvSavePlan {
  const groups: BankCsvSavePlanGroup[] = [];
  let skippedExpenseCount = 0;
  let skippedIncomeCount = 0;
  let excludedTransferCount = 0;

  if (options.includeExpenses) {
    const expense = groupBankCsvFlowByPeriod(rows, "expense", {
      excludeAccountTransfers: options.excludeAccountTransfers,
    });
    groups.push(...expense.groups);
    skippedExpenseCount = expense.skippedCount;
    excludedTransferCount = expense.excludedTransferCount;
  }

  if (options.includeIncome) {
    const income = groupBankCsvFlowByPeriod(rows, "income", {
      excludeAccountTransfers: options.excludeAccountTransfers,
    });
    groups.push(...income.groups);
    skippedIncomeCount = income.skippedCount;
    excludedTransferCount += income.excludedTransferCount;
  }

  groups.sort((a, b) => {
    if (a.year !== b.year) return a.year - b.year;
    if (a.month !== b.month) return a.month - b.month;
    if (a.flow !== b.flow) return a.flow.localeCompare(b.flow);
    return a.category.localeCompare(b.category);
  });

  return {
    groups,
    skippedExpenseCount,
    skippedIncomeCount,
    excludedTransferCount,
  };
}

export function resolveBankCsvMergedActual(
  mergeMode: BankCsvSaveMergeMode,
  importTotal: number,
  existingActual = 0,
): number {
  const merged =
    mergeMode === "add" ? existingActual + importTotal : importTotal;
  return Math.round(merged * 100) / 100;
}

/** Pre-save impact: new vs skipped vs replace-removable prior bankcsv lines. */
export type BankCsvDupImpact = {
  total: number;
  newCount: number;
  dupCount: number;
  /** File lines skipped because Holen / AIS already has the same money that day. */
  aisDupCount: number;
  /** AIS Actuals in the file’s months (any cash account) — drives the account whisper. */
  priorAisCount: number;
  priorBankImportCount: number;
  replaceRemoveCount: number;
  /** Soft-slot skips (`skip_visible_row`) — same day and amount, not a hash dupe. */
  softSkipCount: number;
  /** Holen/manual rows this save links to one skipped bank line (== persist `linked`). */
  linkCount: number;
};

export type BankCsvDupImpactRow = {
  date: string;
  amount: number;
  description: string;
  hashDescription?: string;
  ref?: string;
  refSource?: BankCsvRefSource;
  occurrence?: number;
  flow: "expense" | "income";
  category: string;
  slotMatchText?: string;
};

function bankCsvImpactKeys(row: BankCsvDupImpactRow, accountId: string) {
  return bankCsvImportKeyCandidates({
    date: row.date,
    amount: row.amount,
    description: row.hashDescription || row.description,
    flow: row.flow,
    ref: row.ref,
    refSource: row.refSource,
    occurrence: row.occurrence,
    accountKeyScope: accountId || null,
  });
}

export {
  type BankCsvImportRowMark,
  type BankCsvImportRowPlanItem,
  type BankCsvImportRowSkipMatch,
  bankCsvRowSkipMessageKey,
};

export type BankCsvDupImpactExisting = {
  date: string;
  importHash: string | null;
  accountId?: string | null;
  amount?: number;
  flow?: "income" | "expense";
  splitRole?: BudgetSplitRole | null;
  /** Cleared hashed twins stay loaded for hash maps and do not take a soft slot. */
  cleared?: boolean | null;
  /** Reconcile pair: a hidden twin counts for C-1 only with a visible same-account partner. */
  transferPairId?: string | null;
  /** Import-impact read: hidden twin is sound (partner may sit outside the months). */
  clearedTwinCovers?: boolean | null;
  /** `account_statements.source` (slot tally only; absent if not loaded). */
  statementSource?: "camt" | "csv" | "csv_manual" | "ais" | "manual" | null;
  /** Holen/manual row linked to one bank line (F7b). Not a slot. */
  linkedImportHash?: string | null;
  payee?: string | null;
  bankPayee?: string | null;
};

function bankCsvRowReachesLedgerMatch(
  row: BankCsvDupImpactRow,
  options: BankCsvDupImpactOptions,
): boolean {
  if (row.flow === "expense" && !options.includeExpenses) return false;
  if (row.flow === "income" && !options.includeIncome) return false;
  if (
    options.excludeAccountTransfers &&
    isBudgetAccountTransferCategory(row.category)
  ) {
    return false;
  }
  if (!parseBankTransactionPeriod(row.date)) return false;
  if (!Number.isFinite(row.amount) || row.amount <= 0) return false;
  return true;
}

export { collectBankCsvClaimedExistingHashes } from "@/lib/captain/ai/bank-csv-types-shared";

function bankCsvImpactMonthKey(date: string): string | null {
  const period = parseBankTransactionPeriod(date);
  if (!period) return null;
  return `${period.year}-${String(period.month).padStart(2, "0")}`;
}

type SoftIdentitySlotIndex = {
  slots: Map<string, BudgetActualsSoftIdentitySlotTally>;
  /** Holen/manual slot rows a skipped ref line may link (F7b). */
  linkable: Map<string, number>;
};

function softIdentitySlotIndex(
  matchRows: readonly BankCsvDupImpactRow[],
  existing: readonly BankCsvDupImpactExisting[],
  accountId: string,
  replace: boolean,
): SoftIdentitySlotIndex {
  const importAccountId = accountId.trim();
  if (!importAccountId) return { slots: new Map(), linkable: new Map() };
  const storedHashes = new Set<string>();
  const storedAccountIdByHash = new Map<string, string | null>();
  for (const row of existing) {
    const hash = row.importHash?.trim();
    if (!hash) continue;
    storedHashes.add(hash);
    if (!storedAccountIdByHash.has(hash)) {
      storedAccountIdByHash.set(hash, row.accountId?.trim() || null);
    }
  }
  const lines = matchRows.map((row) => {
    const keys = bankCsvImpactKeys(row, importAccountId);
    return {
      ...row,
      primary: keys.primary,
      legacyClaim: keys.legacyClaim,
      accountId: importAccountId,
    };
  });
  // Hash claims of the whole file, resolved before any line takes a slot.
  const claimed = collectBankCsvClaimedExistingHashes({
    lines,
    storedHashes,
    storedAccountIdByHash,
  });
  // A line a linked row stands for claims that row (not a slot for others).
  const linkedIndex = indexBankCsvLinkedSlots(existing);
  for (const line of lines) {
    if (findStoredBankCsvImportHash(line.primary, storedHashes)) continue;
    const key = findStoredBankCsvImportHash(line.primary, linkedIndex);
    if (
      key &&
      findBankCsvLinkedSlot(line.primary, linkedIndex, importAccountId)
    ) {
      claimed.add(key);
    }
  }
  if (replace) {
    // Rows this Replace save deletes are not slots (same helper as persist).
    const monthKeys = new Set<string>();
    for (const row of matchRows) {
      const key = bankCsvImpactMonthKey(row.date);
      if (key) monthKeys.add(key);
    }
    const doomed = bankCsvReplaceDeleteHashes({
      existing,
      keepImportHashes: bankCsvReplaceKeepHashes(
        lines.map((line) => line.primary),
        claimed,
      ),
      monthKeys,
      accountIds: new Set([importAccountId]),
    });
    for (const hash of doomed) claimed.add(hash);
  }
  // C384-1: a keep claimed by its own hash also covers with its line's text.
  const claimedCoverTexts = budgetActualsClaimedCoverTexts(lines, (line) =>
    findStoredBankCsvImportHash(line.primary, storedHashes),
  );
  const options = {
    accountId: importAccountId,
    claimedImportHashes: claimed,
    claimedCoverTexts,
  };
  // Broken hidden twins take no slot (same helper as persist). Hash claims
  // above still see every row.
  const slotRows = budgetActualsDropBrokenClearedTwins(existing);
  return {
    slots: tallyBudgetActualsSoftIdentitySlots(slotRows, options),
    linkable: countBudgetActualsLinkableSlots(slotRows, options),
  };
}

function consumeSoftIdentitySkip(
  ident: string | null,
  slots: ReadonlyMap<string, BudgetActualsSoftIdentitySlotTally>,
  use: BudgetActualsSoftSlotUse,
  incomingHash: string | null,
  line: Pick<BankCsvDupImpactRow, "description" | "slotMatchText">,
): {
  mark: "skip_open_banking" | "skip_visible_row";
  matchedDate: string | null;
} | null {
  if (!ident) return null;
  // Same helper as persist (C1-3 slots, then the C-1 card slip window).
  const taken = budgetActualsTakeSoftSlotWithCardSlip({
    ident,
    slots,
    incomingHash,
    incomingText: budgetActualsIncomingSlotText(line),
    slotMatchText: line.slotMatchText,
    use,
  });
  if (!taken) return null;
  const matchedDate = taken.matchedIdent.split("|")[1]?.trim() || null;
  return {
    mark: taken.openBanking ? "skip_open_banking" : "skip_visible_row",
    matchedDate,
  };
}

export type BankCsvDupImpactOptions = Pick<
  BankCsvSaveOptions,
  "includeExpenses" | "includeIncome" | "excludeAccountTransfers"
> & {
  /** Selected cash account — required to match Holen / AIS overlap. */
  accountId?: string | null;
};

/**
 * Per-row save mark. Filter, date, and amount skips are known immediately.
 * Ledger duplicates and Open Banking overlap need `existing`.
 * Pass `existing: null` while that check is still running.
 * A repeated line in this file is a duplicate either way.
 */
export function markBankCsvImportRows(
  rows: readonly BankCsvDupImpactRow[],
  existing: readonly BankCsvDupImpactExisting[] | null,
  options: BankCsvDupImpactOptions & { mergeMode?: BankCsvSaveMergeMode },
): BankCsvImportRowMark[] {
  return planBankCsvImportRows(rows, existing, options).marks;
}

/** Per-row save mark plus matched record detail (date + amount) for skipped duplicates. */
export function markBankCsvImportRowsWithMatches(
  rows: readonly BankCsvDupImpactRow[],
  existing: readonly BankCsvDupImpactExisting[] | null,
  options: BankCsvDupImpactOptions & { mergeMode?: BankCsvSaveMergeMode },
): BankCsvImportRowPlanItem[] {
  const { marks, matches } = planBankCsvImportRows(rows, existing, options);
  return marks.map((mark, index) => {
    const match = matches[index];
    return match ? { mark, match } : { mark };
  });
}

/**
 * Marks plus F7b links. A soft-skipped line with a bank ref links one free
 * Holen/manual row on its key (persist: oldest first). A line whose hash a
 * linked row on this account already names is a stored match.
 */
function planBankCsvImportRows(
  rows: readonly BankCsvDupImpactRow[],
  existing: readonly BankCsvDupImpactExisting[] | null,
  options: BankCsvDupImpactOptions & { mergeMode?: BankCsvSaveMergeMode },
): {
  marks: BankCsvImportRowMark[];
  matches: Array<BankCsvImportRowSkipMatch | undefined>;
  linkCount: number;
} {
  const mergeMode = options.mergeMode ?? "add";
  const knowLedger = existing != null;
  const importAccountId = options.accountId?.trim() || "";
  const ledger = indexBankCsvImpactLedger(existing ?? [], importAccountId);
  const softIndex: SoftIdentitySlotIndex = knowLedger
    ? softIdentitySlotIndex(
        rows.filter((row) => bankCsvRowReachesLedgerMatch(row, options)),
        existing ?? [],
        importAccountId,
        mergeMode === "replace",
      )
    : { slots: new Map(), linkable: new Map() };
  const softSlots = softIndex.slots;
  const linkedSlots = indexBankCsvLinkedSlots(existing ?? []);

  const seenInThisBatch = new Set<string>();
  const firstInBatchByPrimary = new Map<string, BankCsvImportRowSkipMatch>();
  const claimedLegacy = new Set<string>();
  const slotUse: BudgetActualsSoftSlotUse = {
    matched: new Map(),
    hiddenUsed: new Map(),
  };
  const linksUsed = new Map<string, number>();
  let linkCount = 0;
  const matches: Array<BankCsvImportRowSkipMatch | undefined> = [];

  const marks = rows.map((row): BankCsvImportRowMark => {
    if (row.flow === "expense" && !options.includeExpenses) {
      matches.push(undefined);
      return "skip_spending";
    }
    if (row.flow === "income" && !options.includeIncome) {
      matches.push(undefined);
      return "skip_income";
    }
    if (
      options.excludeAccountTransfers &&
      isBudgetAccountTransferCategory(row.category)
    ) {
      matches.push(undefined);
      return "skip_transfer";
    }
    if (!parseBankTransactionPeriod(row.date)) {
      matches.push(undefined);
      return "skip_date";
    }
    if (!Number.isFinite(row.amount) || row.amount <= 0) {
      matches.push(undefined);
      return "skip_amount";
    }

    const keys = bankCsvImpactKeys(row, importAccountId);
    // Same order as persist: stored hash first, then a linked slot row.
    const storedHashKey = knowLedger
      ? findStoredBankCsvImportHash(keys.primary, ledger.storedHashes)
      : null;
    const linkedHit =
      knowLedger && !seenInThisBatch.has(keys.primary) && !storedHashKey
        ? findBankCsvLinkedSlot(keys.primary, linkedSlots, importAccountId)
        : null;
    if (linkedHit) {
      seenInThisBatch.add(keys.primary);
      if (!firstInBatchByPrimary.has(keys.primary)) {
        firstInBatchByPrimary.set(keys.primary, {
          date: row.date,
          amount: Math.abs(row.amount),
        });
      }
      const linkedMatch = bankCsvImportHashLookupKeys(keys.primary)
        .map((k) => ledger.byLinkedHash.get(k))
        .find((m) => m != null);
      matches.push(resolveBankCsvSkipMatch(linkedMatch, row));
      return linkedHit.openBanking ? "skip_open_banking" : "skip_duplicate";
    }
    let slot: ReturnType<typeof matchBankCsvStoredLine>;
    if (knowLedger) {
      slot = matchBankCsvStoredLine({
        keys,
        storedHashes: ledger.storedHashes,
        legacyOnAccount: ledger.legacyOnAccount,
        seenPrimary: seenInThisBatch,
        claimedLegacy,
      });
    } else if (seenInThisBatch.has(keys.primary)) {
      slot = "in_file";
    } else {
      seenInThisBatch.add(keys.primary);
      slot = "new";
    }
    if (!firstInBatchByPrimary.has(keys.primary) && slot !== "in_file") {
      firstInBatchByPrimary.set(keys.primary, {
        date: row.date,
        amount: Math.abs(row.amount),
      });
    }
    if (
      slot === "in_file" ||
      ((slot === "stored" || slot === "legacy_claim") &&
        mergeMode !== "replace")
    ) {
      const matched =
        slot === "in_file"
          ? firstInBatchByPrimary.get(keys.primary)
          : slot === "stored" && storedHashKey
            ? ledger.byHash.get(storedHashKey)
            : slot === "legacy_claim" && keys.legacyClaim
              ? ledger.byLegacy.get(keys.legacyClaim)
              : undefined;
      matches.push(resolveBankCsvSkipMatch(matched, row));
      return "skip_duplicate";
    }

    const ident = importAccountId
      ? budgetActualsSoftIdentityKey({
          accountId: importAccountId,
          date: row.date,
          amount: row.amount,
          flow: row.flow,
        })
      : null;
    const softSkip = knowLedger
      ? consumeSoftIdentitySkip(ident, softSlots, slotUse, keys.primary, row)
      : null;
    if (softSkip) {
      if (ident && bankCsvLineCanLinkSlot(keys.primary)) {
        const used = linksUsed.get(ident) ?? 0;
        if (used < (softIndex.linkable.get(ident) ?? 0)) {
          linksUsed.set(ident, used + 1);
          linkCount += 1;
        }
      }
      matches.push({
        date: softSkip.matchedDate || row.date,
        amount: Math.abs(row.amount),
      });
      return softSkip.mark;
    }

    matches.push(undefined);
    return "save";
  });
  return { marks, matches, linkCount };
}

/**
 * Mirrors persist candidate filtering + hash dedupe, and estimates how many
 * prior bankcsv lines in the same months would be removed under replace mode.
 */
export function analyzeBankCsvDupImpact(
  rows: readonly BankCsvDupImpactRow[],
  existing: readonly BankCsvDupImpactExisting[],
  options: BankCsvDupImpactOptions & { mergeMode?: BankCsvSaveMergeMode },
): BankCsvDupImpact {
  const importAccountId = options.accountId?.trim() || "";
  const ledger = indexBankCsvImpactLedger(existing, importAccountId);

  const periodKeys = new Set<string>();
  const keepHashes = new Set<string>();
  for (const row of rows) {
    if (row.flow === "expense" && !options.includeExpenses) continue;
    if (row.flow === "income" && !options.includeIncome) continue;
    if (
      options.excludeAccountTransfers &&
      isBudgetAccountTransferCategory(row.category)
    ) {
      continue;
    }
    const period = parseBankTransactionPeriod(row.date);
    if (period) periodKeys.add(`${period.year}-${period.month}`);
    const keys = bankCsvImpactKeys(row, importAccountId);
    for (const key of bankCsvImportHashLookupKeys(keys.primary)) {
      keepHashes.add(key);
    }
    if (keys.legacyClaim && ledger.legacyOnAccount.has(keys.legacyClaim)) {
      keepHashes.add(keys.legacyClaim);
    }
  }

  let priorBankImportCount = 0;
  for (const row of existing) {
    const period = parseBankTransactionPeriod(row.date);
    if (!period) continue;
    if (!periodKeys.has(`${period.year}-${period.month}`)) continue;
    if (!budgetTransactionOccupiesImportSkipSlot(row)) continue;
    if (isBankAisImportHash(row.importHash)) continue;
    if (!isBankCsvImportHash(row.importHash)) continue;
    if (importAccountId && (row.accountId?.trim() || "") !== importAccountId) {
      continue;
    }
    priorBankImportCount += 1;
  }
  const mergeMode =
    options.mergeMode === "replace" && priorBankImportCount > 0
      ? "replace"
      : "add";
  const { marks, linkCount } = planBankCsvImportRows(rows, existing, {
    ...options,
    mergeMode,
  });
  let total = 0;
  let newCount = 0;
  let dupCount = 0;
  let aisDupCount = 0;
  let softSkipCount = 0;
  for (const mark of marks) {
    if (
      mark === "skip_spending" ||
      mark === "skip_income" ||
      mark === "skip_transfer"
    ) {
      continue;
    }
    total += 1;
    if (mark === "save") {
      newCount += 1;
      continue;
    }
    dupCount += 1;
    if (mark === "skip_open_banking") aisDupCount += 1;
    if (mark === "skip_visible_row") softSkipCount += 1;
  }

  let replaceRemoveCount = 0;
  let priorAisCount = 0;
  for (const row of existing) {
    const period = parseBankTransactionPeriod(row.date);
    if (!period) continue;
    if (!periodKeys.has(`${period.year}-${period.month}`)) continue;
    if (!budgetTransactionOccupiesImportSkipSlot(row)) continue;
    if (isBankAisImportHash(row.importHash)) {
      priorAisCount += 1;
      continue;
    }
    if (!isBankCsvImportHash(row.importHash)) continue;
    if (importAccountId && (row.accountId?.trim() || "") !== importAccountId) {
      continue;
    }
    if (row.importHash && !keepHashes.has(row.importHash)) {
      replaceRemoveCount += 1;
    }
  }

  return {
    total,
    newCount,
    dupCount,
    aisDupCount,
    priorAisCount,
    priorBankImportCount,
    replaceRemoveCount,
    softSkipCount,
    linkCount,
  };
}

export type CrossAccountImportWarning = {
  /** File lines that match a visible row on another own account. */
  count: number;
  accountName: string | null;
  /** Me filter: other members' rows are not in this count. */
  meExcludesOthers: boolean;
};

export type CrossAccountImportExisting = BankCsvDupImpactExisting & {
  payee?: string | null;
  bankPayee?: string | null;
  userId?: string | null;
};

/** Inbox-visible booking: not a split identity or leg, not a cleared hashed twin. */
function crossAccountRowIsVisible(row: CrossAccountImportExisting): boolean {
  if (row.splitRole === "identity" || row.splitRole === "leg") return false;
  return !budgetTransactionIsInboxHidden({
    cleared: row.cleared === true,
    importHash: row.importHash ?? null,
    splitRole: row.splitRole ?? null,
  });
}

/**
 * Warn-only (D3). Never changes marks, persist, Hinzu, or reconcile pairs.
 * Counts file lines that match a visible row on another own account: same
 * date, signed amount, and a shared payee token. Each stored row matches
 * one line. Rows on accounts outside `visibleAccountIds` (the accounts the
 * viewer sees under the current person filter) or of another member under
 * "Me" never count.
 */
export function countCrossAccountImportWarning(input: {
  rows: readonly Pick<
    BankCsvDupImpactRow,
    "date" | "amount" | "flow" | "description"
  >[];
  existing: readonly CrossAccountImportExisting[];
  importAccountId: string;
  accountNames?: ReadonlyMap<string, string>;
  /** Accounts loaded under the current person filter. Omit = no limit. */
  visibleAccountIds?: ReadonlySet<string> | null;
  personFilter?: "me" | "all" | "person";
  viewerUserId?: string | null;
}): CrossAccountImportWarning {
  const importAccountId = input.importAccountId.trim();
  const meExcludesOthers = input.personFilter === "me";
  const byAccount = new Map<string, number>();
  const used = new Set<number>();
  let count = 0;
  for (const row of input.rows) {
    if (!parseBankTransactionPeriod(row.date)) continue;
    if (!Number.isFinite(row.amount) || row.amount <= 0) continue;
    const signed = row.flow === "income" ? row.amount : -row.amount;
    let matchedAccount: string | null = null;
    for (let index = 0; index < input.existing.length; index++) {
      if (used.has(index)) continue;
      const stored = input.existing[index];
      if (!stored) continue;
      const accountId = stored.accountId?.trim() || "";
      if (!accountId || accountId === importAccountId) continue;
      if (input.visibleAccountIds && !input.visibleAccountIds.has(accountId)) {
        continue;
      }
      if (
        meExcludesOthers &&
        input.viewerUserId &&
        stored.userId &&
        stored.userId !== input.viewerUserId
      ) {
        continue;
      }
      if (!crossAccountRowIsVisible(stored)) continue;
      if (String(stored.date).slice(0, 10) !== row.date.slice(0, 10)) continue;
      const storedAmount = Number(stored.amount);
      if (!Number.isFinite(storedAmount)) continue;
      const storedSigned =
        stored.flow === "income" ? storedAmount : -storedAmount;
      if (storedSigned.toFixed(2) !== signed.toFixed(2)) continue;
      const payee = stored.bankPayee?.trim() || stored.payee?.trim() || "";
      if (!payeeHasTokenOverlap(payee, row.description)) continue;
      used.add(index);
      matchedAccount = accountId;
      break;
    }
    if (!matchedAccount) continue;
    count += 1;
    byAccount.set(matchedAccount, (byAccount.get(matchedAccount) ?? 0) + 1);
  }
  let accountName: string | null = null;
  let best = 0;
  for (const [accountId, n] of byAccount) {
    if (n > best) {
      best = n;
      accountName = input.accountNames?.get(accountId) ?? accountId;
    }
  }
  return { count, accountName, meExcludesOthers };
}

/**
 * Same file again under Replace still rewrites bank text on matching
 * `bankcsv:` lines. Add-only, and a replace that only overlaps Holen, do not.
 * A save that links Holen/manual rows (F7b) runs even at 0 new.
 */
export function bankCsvImportSaveIsNoop(input: {
  total: number;
  newCount: number;
  dupCount: number;
  aisDupCount: number;
  replaceRemoveCount: number;
  linkCount?: number;
  mode: "add" | "replace";
}): boolean {
  if (input.total <= 0 || input.newCount > 0) return false;
  if ((input.linkCount ?? 0) > 0) return false;
  if (input.mode === "add") return true;
  if (input.replaceRemoveCount > 0) return false;
  const fileDupCount = Math.max(0, input.dupCount - input.aisDupCount);
  return fileDupCount === 0;
}

export function listBankCsvSavePeriods(
  plan: BankCsvSavePlan,
): BankTransactionPeriod[] {
  const byKey = new Map<string, BankTransactionPeriod>();
  for (const group of plan.groups) {
    const key = `${group.year}|${group.month}`;
    if (!byKey.has(key)) {
      byKey.set(key, { year: group.year, month: group.month });
    }
  }
  return [...byKey.values()].sort((a, b) => {
    if (a.year !== b.year) return a.year - b.year;
    return a.month - b.month;
  });
}

/** Months of the rows' days plus card slip window days, as persist loads (C384-2). */
export function listBankCsvRowPeriods(
  rows: readonly Parameters<typeof budgetActualsLineLookupDates>[0][],
): BankTransactionPeriod[] {
  const byKey = new Map<string, BankTransactionPeriod>();
  for (const day of rows.flatMap(budgetActualsLineLookupDates)) {
    const period = parseBankTransactionPeriod(day);
    if (!period) continue;
    const key = `${period.year}|${period.month}`;
    if (!byKey.has(key)) byKey.set(key, period);
  }
  return [...byKey.values()].sort((a, b) => {
    if (a.year !== b.year) return a.year - b.year;
    return a.month - b.month;
  });
}

export type BankCsvRowCapResult<T> = {
  rows: T[];
  total: number;
  truncated: number;
};

/** Cap import rows for review/AI/save — stable first-N order. */
export function capBankCsvImportRows<T>(
  rows: readonly T[],
  max = BANK_CSV_MAX_IMPORT_ROWS,
): BankCsvRowCapResult<T> {
  const total = rows.length;
  if (total <= max) {
    return { rows: [...rows], total, truncated: 0 };
  }
  return {
    rows: rows.slice(0, max) as T[],
    total,
    truncated: total - max,
  };
}

/** The imported month, on its bookings: what still needs a category is first. */
export function bankCsvSpendHref(period: BankTransactionPeriod): string {
  return `/budget/spend?year=${period.year}&month=${period.month}&view=bookings`;
}

export function formatBankCsvSavePlanSummary(plan: BankCsvSavePlan): string {
  const expenseGroups = plan.groups.filter((g) => g.flow === "expense");
  const incomeGroups = plan.groups.filter((g) => g.flow === "income");
  const months = [
    ...new Set(plan.groups.map((g) => `${g.year}-${g.month}`)),
  ].sort();
  const monthLabel = months
    .map((key) => {
      const [year, month] = key.split("-").map(Number);
      return formatBankTransactionPeriodLabel({ year, month });
    })
    .join(", ");

  const parts: string[] = [];
  if (expenseGroups.length > 0) {
    parts.push(`${expenseGroups.length} spending`);
  }
  if (incomeGroups.length > 0) {
    parts.push(`${incomeGroups.length} income`);
  }
  if (!parts.length) return "Nothing to save";
  return `${parts.join(" + ")} lines${monthLabel ? ` · ${monthLabel}` : ""}`;
}

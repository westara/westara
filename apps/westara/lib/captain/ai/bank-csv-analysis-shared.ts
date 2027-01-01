/** Bank CSV local analysis, charts, Grok merge, and statement summary. */

import type { IntelligenceChartPoint } from "@/lib/captain/ai/ai-intelligence-shared";
import {
  isArt9ExcludedCategory,
  matchesArt9CustomLabel,
} from "@/lib/captain/ai/art9-exclusions-shared";
import { isAskProtectedPlaceholderLabel } from "@/lib/captain/ai/ask-art9-category-mask-shared";
import type {
  BankCsvFormat,
  BankStatementMeta,
  ParseBankCsvResult,
  ParsedBankTransaction,
} from "@/lib/captain/ai/bank-csv-parsers";
import {
  bankFormatLabel,
  getCamtDisplayLabel,
  isCamtFormat,
} from "@/lib/captain/ai/bank-csv-parsers";
import {
  deriveBankCsvAnalysisPeriod,
  formatBankTransactionPeriodLabel,
} from "@/lib/captain/ai/bank-csv-periods-shared";
import type { BankCsvPrintedBalance } from "@/lib/captain/ai/bank-csv-printed-balance-shared";
import {
  BANK_CSV_SLOT_MATCH_TEXT_MAX,
  type BankCsvAnalyzeRequest,
  type BankCsvAnalyzeResult,
  type BankCsvAnomalyFlag,
  type BankCsvTransactionRow,
} from "@/lib/captain/ai/bank-csv-types-shared";
import { isCfoCountableIncome } from "@/lib/captain/ai/cfo-pack-shared";
import {
  bankBookingCategorizeText,
  bankBookingHeadline,
} from "@/lib/captain/budget/bank-booking-identity-shared";
import {
  CASH_WITHDRAWAL_SPENDING_CATEGORY,
  isCashWithdrawalBookingText,
} from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import {
  BUDGET_EXPENSE_CATEGORY_VALUES,
  BUDGET_INCOME_CATEGORY_VALUES,
  isBudgetAccountTransferCategory,
  normalizeBudgetCategory,
  UNCATEGORIZED_BUDGET_CATEGORY,
} from "@/lib/captain/budget/budget-categories-shared";
import {
  bookingLooksLikeInternalTransfer,
  internalTransferCategoryForBooking,
  type ListedTransferAccount,
} from "@/lib/captain/budget/budget-internal-transfer-shared";
import { localBrandCategory } from "@/lib/captain/budget/budget-local-brand-categories-shared";
import {
  computeStatementIntegrity,
  type StatementIntegrityResult,
  statementIntegrityTxsFromBankRows,
} from "@/lib/captain/budget/budget-statement-integrity-shared";
import {
  type SavingsAccountRef,
  savingsActualParts,
  savingsRateFromActual,
} from "@/lib/captain/budget/savings-shared";
import { parseGermanDateInput } from "@/lib/captain/core/date-input-shared";
import { foldEuropeanLetters } from "@/lib/captain/core/european-letters-shared";
import type { MerchantCategoryLock } from "@/lib/captain/merchants/merchant-category-lock-shared";
import { merchantCategoryForBooking } from "@/lib/captain/merchants/merchant-category-lock-shared";

function heuristicIncomeCategory(description: string): string {
  // TAN method, SEPA rail, and a bare "Kreditkarte" stay uncategorized.
  // Only a settlement or an own-account phrase is a transfer.
  if (bookingLooksLikeInternalTransfer(description)) return "Account transfer";
  const d = description.toLowerCase();
  if (/dividende|gesch\.anteil/.test(d)) return "Dividends & Interest";
  if (/wertpapierverkauf|effektenverkauf|steuerausgleich/.test(d))
    return "Asset Sale Proceeds";
  if (/auseinandersetzung|erbschaft|schenkung/.test(d)) return "Transfers In";
  if (/gehalt|salary|payroll|lohn/.test(d)) return "Salary — Full-time";
  if (
    /kindergeld|elterngeld|wohngeld|arbeitslosengeld|bürgergeld|buergergeld|child benefit|unemployment|government benefit|housing benefit|rentenversicherung|altersrente|\brente\b|state pension|beamtenpension/.test(
      d,
    )
  )
    return "Government Benefits";
  if (/erstattung|refund|rückbuchung|rueckbuchung/.test(d)) return "Refunds";
  if (/gutschrift|überweisungsgutschr|ueberweisungsgutschr/.test(d))
    return "Transfers In";
  return "Other";
}

function heuristicExpenseCategory(
  description: string,
  merchantCategoryLocks?: readonly MerchantCategoryLock[],
): string {
  if (isCashWithdrawalBookingText(description)) {
    return CASH_WITHDRAWAL_SPENDING_CATEGORY;
  }
  if (bookingLooksLikeInternalTransfer(description)) return "Account transfer";
  return (
    merchantCategoryForBooking(description, merchantCategoryLocks) ??
    localBrandCategory(description) ??
    UNCATEGORIZED_BUDGET_CATEGORY
  );
}

/** Open expense when nothing local matched. UI: Not categorized. */
export const BANK_CSV_LEFTOVER_EXPENSE_CATEGORY = UNCATEGORIZED_BUDGET_CATEGORY;

/** Income fallback when no unique local match. */
export const BANK_CSV_LEFTOVER_INCOME_CATEGORY = "Other";

const PAYEE_CLUSTER_NOISE = new Set([
  "ag",
  "co",
  "danke",
  "dank",
  "fil",
  "filiale",
  "fuer",
  "fur",
  "gmbh",
  "inc",
  "kg",
  "ltd",
  "ohg",
  "sagt",
  "se",
  "ug",
  "und",
]);

/**
 * Same shop, ignoring legal form, word order, and slip noise.
 * Too-short keys stay ungrouped so unrelated rows are not merged.
 */
export function bankCsvPayeeClusterKey(
  description: string | null | undefined,
): string | null {
  const headline = bankBookingHeadline(description);
  const tokens = foldEuropeanLetters(headline)
    .replace(/[^a-z0-9&+]+/g, " ")
    .split(/\s+/)
    .filter((token) => {
      if (token.length < 2) return false;
      if (PAYEE_CLUSTER_NOISE.has(token)) return false;
      if (/^\d+$/.test(token) || /\d{4,}/.test(token)) return false;
      return true;
    })
    .sort();
  if (tokens.length === 0) return null;
  const key = tokens.join(" ");
  return key.length >= 3 ? key : null;
}

/** Other, shown as Not categorized, or Miscellaneous. Not a confident choice. */
function isOpenBankCsvCategory(row: {
  category: string;
  flow: "income" | "expense";
}): boolean {
  return (
    isBankCsvCategorizeLeftover(row) ||
    row.category === "Miscellaneous" ||
    row.category === UNCATEGORIZED_BUDGET_CATEGORY
  );
}

/**
 * One category per shop inside a single import.
 * Spreads a single confident category onto leftover siblings.
 * A Kontotransfer, or two disagreeing categories, stays put.
 * When the shop was only split between the two open labels, both become Other.
 */
export function alignBankCsvCategoriesByPayee(
  rows: readonly BankCsvTransactionRow[],
): BankCsvTransactionRow[] {
  const groups = new Map<string, number[]>();
  rows.forEach((row, index) => {
    const payeeKey = bankCsvPayeeClusterKey(row.description);
    if (!payeeKey) return;
    const groupKey = `${row.flow}|${payeeKey}`;
    const indexes = groups.get(groupKey);
    if (indexes) indexes.push(index);
    else groups.set(groupKey, [index]);
  });

  const next = [...rows];
  for (const indexes of groups.values()) {
    if (indexes.length < 2) continue;
    let sawTransfer = false;
    const confident = new Set<string>();
    for (const index of indexes) {
      const row = rows[index];
      if (!row || isOpenBankCsvCategory(row)) continue;
      if (isBudgetAccountTransferCategory(row.category)) {
        sawTransfer = true;
        continue;
      }
      confident.add(row.category);
    }
    if (sawTransfer) continue;
    const category =
      confident.size === 1
        ? [...confident][0]
        : confident.size === 0
          ? UNCATEGORIZED_BUDGET_CATEGORY
          : null;
    if (!category) continue;
    const openLabels = new Set(
      indexes.map((index) => rows[index]?.category).filter(Boolean),
    );
    if (confident.size === 0 && openLabels.size < 2) continue;
    for (const index of indexes) {
      const row = next[index];
      if (!row || !isOpenBankCsvCategory(row) || row.category === category) {
        continue;
      }
      next[index] = {
        ...row,
        category,
        suggestedCategory: undefined,
        suggestionDelta: undefined,
      };
    }
  }
  return next;
}

/** Merchant name sent to Grok. The slip and the account number stay local. */
export function bankCsvGrokMerchantLabel(
  description: string | null | undefined,
): string {
  return bankBookingHeadline(description)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

/**
 * True when the line is still the open bucket.
 * New imports use Other. Expense rows already filed as Miscellaneous stay
 * open, so a later suggestion can still move them.
 */
export function isBankCsvCategorizeLeftover(row: {
  category: string;
  flow: "income" | "expense";
}): boolean {
  if (row.flow === "income") {
    return row.category === BANK_CSV_LEFTOVER_INCOME_CATEGORY;
  }
  return (
    row.category === BANK_CSV_LEFTOVER_EXPENSE_CATEGORY ||
    row.category === CASH_WITHDRAWAL_SPENDING_CATEGORY
  );
}

function heuristicCategory(
  description: string,
  flow: "expense" | "income" = "expense",
  listedAccounts?: readonly ListedTransferAccount[],
  hostAccountId?: string | null,
  merchantCategoryLocks?: readonly MerchantCategoryLock[],
): string {
  const category =
    flow === "income"
      ? heuristicIncomeCategory(description)
      : heuristicExpenseCategory(description, merchantCategoryLocks);
  if (
    listedAccounts &&
    isBankCsvCategorizeLeftover({ category, flow }) &&
    internalTransferCategoryForBooking({
      text: description,
      flow,
      listedAccounts,
      hostAccountId,
    })
  ) {
    return "Account transfer";
  }
  return category;
}

export type BankCsvAiRowOverlay = {
  id: string;
  category: string;
  suggestedCategory?: string;
  suggestionDelta?: number;
  flags: BankCsvAnomalyFlag[];
};

/**
 * Unique local merchant/payee match — null when the line stays leftover.
 * Used by Phase C recategorize proposals; never overwrites a unique match.
 */
export function uniqueLocalCategoryForPayee(
  payee: string,
  flow: "income" | "expense",
): string | null {
  const text = bankBookingCategorizeText(payee) || payee;
  if (flow === "expense" && isCashWithdrawalBookingText(text)) {
    return CASH_WITHDRAWAL_SPENDING_CATEGORY;
  }
  const category = heuristicCategory(text, flow);
  if (isBankCsvCategorizeLeftover({ category, flow })) return null;
  return category;
}

/**
 * Open CSV lines Grok may propose a category for.
 * A cash withdrawal stays local. The proposal is not the booked category.
 */
export function bankCsvGrokLeftoverTransactions<
  T extends { id: string; description?: string | null },
>(
  rows: readonly {
    id: string;
    category: string;
    flow: "income" | "expense";
  }[],
  transactions: readonly T[],
): T[] {
  return leftoverBankCsvTransactions(rows, transactions).filter(
    (tx) => !isCashWithdrawalBookingText(tx.description),
  );
}

export function leftoverBankCsvTransactions<T extends { id: string }>(
  rows: readonly { id: string; category: string; flow: "income" | "expense" }[],
  transactions: readonly T[],
): T[] {
  const leftoverIds = new Set<string>();
  for (const row of rows) {
    if (isBankCsvCategorizeLeftover(row)) leftoverIds.add(row.id);
  }
  if (leftoverIds.size === 0) return [];
  const leftover: T[] = [];
  for (const tx of transactions) {
    if (leftoverIds.has(tx.id)) leftover.push(tx);
  }
  return leftover;
}

/**
 * Catalog for bank-CSV Grok: expense ∪ income ∪ custom (Art. 9 stripped
 * later by formatOutboundCategoryListForXai). Income leftovers need Salary
 * etc.; expense-only catalogs rejected them as unknown.
 */
export function buildBankCsvAiCategoryCatalog(
  customCategories: readonly string[] = [],
): string[] {
  return [
    ...new Set([
      ...BUDGET_EXPENSE_CATEGORY_VALUES,
      ...BUDGET_INCOME_CATEGORY_VALUES,
      ...customCategories,
    ]),
  ].filter((label) => !isBudgetAccountTransferCategory(label));
}

/**
 * Accept a Grok category only when it is in the real outbound allowlist.
 * Placeholders, Art. 9 labels, and unknown values become null (uncategorized).
 */
export function resolveBankCsvAiCategoryAgainstAllowed(
  raw: string | undefined,
  flow: "income" | "expense",
  allowed: ReadonlySet<string>,
): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (isAskProtectedPlaceholderLabel(trimmed)) return null;
  if (isArt9ExcludedCategory(trimmed)) return null;
  if (matchesArt9CustomLabel(trimmed)) return null;
  // Proven Kontotransfer is applied locally. A model guess stays uncategorized.
  if (
    isBudgetAccountTransferCategory(trimmed) ||
    isBudgetAccountTransferCategory(normalizeBudgetCategory(trimmed, flow))
  ) {
    return null;
  }
  const normalized = normalizeBudgetCategory(trimmed, flow);
  if (allowed.has(normalized)) return normalized;
  if (allowed.has(trimmed)) return trimmed;
  return null;
}

function acceptBankCsvAiLabel(
  raw: string | undefined,
  flow: "income" | "expense",
  allowed: ReadonlySet<string> | null,
): string | null {
  if (!raw) return null;
  if (allowed == null) {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (
      isAskProtectedPlaceholderLabel(trimmed) ||
      isArt9ExcludedCategory(trimmed) ||
      matchesArt9CustomLabel(trimmed)
    ) {
      return null;
    }
    return trimmed;
  }
  return resolveBankCsvAiCategoryAgainstAllowed(raw, flow, allowed);
}

/**
 * Turn a Grok category on an open line into a proposal.
 * The booked category stays the open bucket until the captain confirms.
 * Unique local / payee-rule matches are never overwritten.
 * Invalid / placeholder AI categories stay leftover (uncategorized).
 */
export function mergeBankCsvAiLeftoverRows(
  base: BankCsvTransactionRow[],
  aiRows: readonly BankCsvAiRowOverlay[],
  allowedCategories?: ReadonlySet<string> | readonly string[],
): BankCsvTransactionRow[] {
  const allowed =
    allowedCategories == null
      ? null
      : allowedCategories instanceof Set
        ? allowedCategories
        : new Set(
            [...allowedCategories]
              .map((c) => c.trim())
              .filter((c) => c.length > 0),
          );
  const byId = new Map(aiRows.map((row) => [row.id, row]));
  return base.map((row) => {
    if (!isBankCsvCategorizeLeftover(row)) return row;
    const ai = byId.get(row.id);
    if (!ai) return row;
    const fromCategory = acceptBankCsvAiLabel(ai.category, row.flow, allowed);
    const fromSuggestion = acceptBankCsvAiLabel(
      ai.suggestedCategory,
      row.flow,
      allowed,
    );
    const suggestedCategory =
      fromCategory && fromCategory !== row.category
        ? fromCategory
        : fromSuggestion && fromSuggestion !== row.category
          ? fromSuggestion
          : undefined;
    return {
      ...row,
      category: row.category,
      suggestedCategory,
      suggestionDelta:
        suggestedCategory == null ? undefined : (ai.suggestionDelta ?? 1),
      flags: ai.flags,
    };
  });
}

export function summarizeBankCsvRows(
  rows: BankCsvTransactionRow[],
  accounts: readonly SavingsAccountRef[] = [],
): Pick<
  BankCsvAnalyzeResult,
  | "totalSpentEur"
  | "totalIncomeEur"
  | "savingsRatePct"
  | "topCategories"
  | "categoryChart"
  | "trendChart"
  | "waterfallChart"
  | "duplicateCount"
  | "anomalyCount"
> {
  const totalSpentEur = rows
    .filter((r) => r.flow === "expense")
    .reduce((s, r) => s + r.amount, 0);
  const totalIncomeEur = rows
    .filter((r) => r.flow === "income")
    .reduce((s, r) => s + r.amount, 0);
  let countableIncome = 0;
  for (const row of rows) {
    if (isCfoCountableIncome(row)) countableIncome += row.amount;
  }
  const dates = rows
    .map((row) => row.date.slice(0, 10))
    .filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date))
    .sort();
  const parts = savingsActualParts({
    bookings: rows.map((row) => ({
      id: row.id,
      date: row.date,
      amount: row.amount,
      flow: row.flow,
      accountId: row.accountId,
      category: row.category,
    })),
    accounts,
    from: dates[0] ?? "0001-01-01",
    to: dates[dates.length - 1] ?? "9999-12-31",
  });
  const savingsRatePct =
    savingsRateFromActual(parts.actual, countableIncome) ?? 0;
  const duplicateCount = rows.filter((r) =>
    r.flags.includes("duplicate"),
  ).length;
  const anomalyCount = rows.filter((r) => r.flags.length > 0).length;

  const charts = buildChartsFromRows(rows);
  return {
    totalSpentEur,
    totalIncomeEur,
    savingsRatePct,
    duplicateCount,
    anomalyCount,
    ...charts,
  };
}

function buildChartsFromRows(rows: BankCsvTransactionRow[]): {
  categoryChart: IntelligenceChartPoint[];
  trendChart: IntelligenceChartPoint[];
  waterfallChart: IntelligenceChartPoint[];
  topCategories: BankCsvAnalyzeResult["topCategories"];
} {
  const expenses = rows.filter((r) => r.flow === "expense");
  const byCategory = new Map<string, number>();
  for (const row of expenses) {
    byCategory.set(
      row.category,
      (byCategory.get(row.category) ?? 0) + row.amount,
    );
  }
  const totalSpent = [...byCategory.values()].reduce((s, v) => s + v, 0);
  const sorted = [...byCategory.entries()].sort((a, b) => b[1] - a[1]);
  const categoryChart = sorted.slice(0, 8).map(([label, value]) => ({
    label,
    value,
  }));
  const topCategories = sorted.slice(0, 5).map(([category, amount]) => ({
    category,
    amount,
    sharePct:
      totalSpent > 0 ? Math.round((amount / totalSpent) * 1000) / 10 : 0,
  }));

  const byDay = new Map<string, number>();
  for (const row of expenses) {
    const key = row.date.slice(0, 10) || row.date;
    byDay.set(key, (byDay.get(key) ?? 0) + row.amount);
  }
  const trendChart = [...byDay.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-14)
    .map(([label, value]) => ({ label, value }));

  let running = 0;
  const waterfallChart = sorted.slice(0, 6).map(([label, value]) => {
    running += value;
    return { label, value, secondary: running };
  });

  return { categoryChart, trendChart, waterfallChart, topCategories };
}

/**
 * When Grok returns after a local-first paint, keep categories the captain already
 * changed (manual, suggestion accept, or autopilot apply). Other fields may still
 * pick up flags/suggestions from Grok for protected rows.
 */
export function mergeBankCsvGrokUpgrade(input: {
  currentRows: readonly BankCsvTransactionRow[];
  grokResult: BankCsvAnalyzeResult;
  protectedIds: ReadonlySet<string>;
}): BankCsvAnalyzeResult {
  const grokById = new Map(input.grokResult.rows.map((r) => [r.id, r]));
  const rows: BankCsvTransactionRow[] = input.currentRows.map((current) => {
    const grok = grokById.get(current.id);
    if (!grok) return current;
    if (input.protectedIds.has(current.id)) {
      const keepSuggestion =
        grok.suggestedCategory != null &&
        grok.suggestedCategory !== current.category;
      return {
        ...current,
        flags: grok.flags.length > 0 ? grok.flags : current.flags,
        suggestedCategory: keepSuggestion
          ? grok.suggestedCategory
          : current.suggestedCategory,
        suggestionDelta: keepSuggestion
          ? grok.suggestionDelta
          : current.suggestionDelta,
      };
    }
    return {
      ...grok,
      description: current.description,
      slotMatchText: current.slotMatchText,
      hashDescription: current.hashDescription ?? grok.hashDescription,
      ref: current.ref ?? grok.ref,
      refSource: current.refSource ?? grok.refSource,
      occurrence: current.occurrence ?? grok.occurrence,
    };
  });
  const summary = summarizeBankCsvRows(rows);
  return {
    ...input.grokResult,
    rows,
    ...summary,
  };
}

/** Grok/API haystack: keep settlement and ATM purpose, drop POS slip noise. */
/** Short booking text for rules, duplicate checks and Grok. */
export function clampCategorizeDescription(description: string): string {
  const full = bankBookingCategorizeText(description);
  const hay =
    bookingLooksLikeInternalTransfer(full) || isCashWithdrawalBookingText(full)
      ? full
      : bankBookingHeadline(description) || full;
  return (hay || description).slice(0, 256);
}

/** Clamp parse rows to analyze-csv Zod limits (avoids mid-spinner 400s). */
export function clampBankCsvApiTransaction<
  T extends {
    id: string;
    date: string;
    description: string;
    currency: string;
    hashDescription?: string;
    ref?: string;
    occurrence?: number;
  },
>(tx: T): T {
  return {
    ...tx,
    // Prefer full id when short; otherwise keep head+tail under 64 chars.
    id:
      tx.id.length <= 64
        ? tx.id
        : `${tx.id.slice(0, 48)}${tx.id.slice(-15)}`.slice(0, 64),
    date: tx.date.slice(0, 32),
    description: clampCategorizeDescription(tx.description),
    hashDescription: tx.hashDescription?.slice(0, 256),
    ref: tx.ref?.replace(/\s+/g, "").slice(0, 128),
    occurrence:
      tx.occurrence != null && tx.occurrence >= 1
        ? Math.trunc(tx.occurrence)
        : tx.occurrence,
    currency: (tx.currency || "EUR").slice(0, 8),
  };
}

/**
 * Full parsed booking text for the C-1 card slip window, when the clamp cut
 * it (`clampBankCsvApiTransaction`). Undefined when the clamp kept it whole.
 */
export function bankCsvSlotMatchText(description: string): string | undefined {
  const full = description.trim().slice(0, BANK_CSV_SLOT_MATCH_TEXT_MAX).trim();
  if (!full || full === clampCategorizeDescription(description)) {
    return undefined;
  }
  return full;
}

/**
 * Local analysis rows map 1:1 to the request transactions. Put each parsed
 * line's full booking text on its row; the Grok request never carries it.
 */
export function withBankCsvSlotMatchText(
  rows: readonly BankCsvTransactionRow[],
  parsed: readonly { description: string }[],
): BankCsvTransactionRow[] {
  if (rows.length !== parsed.length) return [...rows];
  return rows.map((row, i) => {
    const slotMatchText = bankCsvSlotMatchText(parsed[i]?.description ?? "");
    return slotMatchText ? { ...row, slotMatchText } : row;
  });
}

export function buildLocalBankCsvAnalysis(
  request: BankCsvAnalyzeRequest,
): BankCsvAnalyzeResult {
  const seen = new Map<string, number>();
  const rows: BankCsvTransactionRow[] = request.transactions.map((tx) => {
    const category = heuristicCategory(
      tx.description,
      tx.flow,
      request.listedAccounts,
      request.hostAccountId,
      request.merchantCategoryLocks,
    );
    const key = tx.ref
      ? `ref:${tx.ref}`
      : `${tx.date}|${tx.amount}|${tx.description.toLowerCase()}|${tx.occurrence ?? 1}`;
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    const flags: BankCsvAnomalyFlag[] = [];
    if (count > 1) flags.push("duplicate");
    if (tx.amount > 500 && tx.flow === "expense") flags.push("unusual_amount");
    if (!tx.date.trim()) flags.push("missing_date");
    return {
      ...tx,
      category,
      flags,
    };
  });

  const summary = summarizeBankCsvRows(rows);

  const period = deriveBankCsvAnalysisPeriod(request.transactions);
  return {
    headline: `Bank data supercharged — ${formatBankTransactionPeriodLabel(period)} (Demo)`,
    summaryMarkdown: `### Offline categorization\n\nParsed **${rows.length}** rows as **${request.format}**. Connect Grok API credits for AI categorization.`,
    format: request.format,
    ...summary,
    rows,
    advice: [],
    modelId: "local-demo",
    source: "local",
  };
}

export function applyRowSuggestion(
  row: BankCsvTransactionRow,
): BankCsvTransactionRow {
  if (row.suggestedCategory && row.suggestionDelta != null) {
    return {
      ...row,
      category: row.suggestedCategory,
      applied: true,
    };
  }
  return row;
}

export function applyAllSuggestions(
  rows: BankCsvTransactionRow[],
): BankCsvTransactionRow[] {
  return rows.map((row) => applyRowSuggestion(row));
}

// ---------------------------------------------------------------------------
// Post-parse summary helpers for premium import UX (CSV + CAMT)
// ---------------------------------------------------------------------------

export type BankStatementSummary = {
  format: BankCsvFormat;
  txCount: number;
  /** Inclusive window, earliest day first. ISO `YYYY-MM-DD`. */
  dateRangeStart: string | null;
  dateRangeEnd: string | null;
  /** Same window as `dateRangeStart`–`dateRangeEnd`, earliest first. */
  dateRange: string | null;
  totalIncomeEur: number;
  totalExpenseEur: number;
  isCamt: boolean;
  badgeLabel: string;
  benefitLine: string;
  /** Statement check (opening + txs = closing). Always set after parse. */
  integrity: StatementIntegrityResult;
  periodStart: string | null;
  periodEnd: string | null;
  iban: string | null;
  /** CAMT account name / owner when present — preferred import-label default. */
  accountName: string | null;
  /** Servicer bank name when present. */
  institutionName: string | null;
  multiStatement: boolean;
  /** Balance the bank printed in the file, with its own day. */
  printedBalance: BankCsvPrintedBalance | null;
  /** Lines of the file that are not in the import, by reason. */
  leftOut: BankStatementLeftOut;
};

export type BankStatementLeftOut = {
  unread: number;
  pending: number;
  otherList: number;
};

/**
 * Run statement balance integrity on a parse result (CAMT balances or CSV unknown).
 * Same function path for future AIS batches — only source of balances differs.
 */
export function computeParseStatementIntegrity(input: {
  transactions: readonly ParsedBankTransaction[];
  statement?: BankStatementMeta | null;
  multiStatement?: boolean;
}): StatementIntegrityResult {
  const { transactions, transactionCurrencies } =
    statementIntegrityTxsFromBankRows([...input.transactions]);
  return computeStatementIntegrity({
    opening: input.statement?.opening,
    closing: input.statement?.closing,
    transactions,
    currency: input.statement?.currency ?? null,
    transactionCurrencies,
    multiStatement: input.multiStatement === true,
  });
}

/** `YYYY-MM-DD` or German `DD.MM.YYYY` → ISO day. Invalid calendar days are dropped. */
export function bankStatementIsoDay(
  raw: string | null | undefined,
): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const iso = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) {
    const year = Number(iso[1]);
    const month = Number(iso[2]);
    const day = Number(iso[3]);
    const parsed = new Date(year, month - 1, day);
    if (
      parsed.getFullYear() !== year ||
      parsed.getMonth() !== month - 1 ||
      parsed.getDate() !== day
    ) {
      return null;
    }
    return `${iso[1]}-${iso[2]}-${iso[3]}`;
  }
  return parseGermanDateInput(trimmed);
}

/**
 * Earliest and latest calendar day. German `DD.MM.YYYY` does not sort as text
 * (`01.09` would otherwise land before `31.08`).
 */
export function bankStatementChronologicalSpan(
  dates: readonly (string | null | undefined)[],
): { start: string; end: string } | null {
  let start: string | null = null;
  let end: string | null = null;
  for (const raw of dates) {
    const iso = bankStatementIsoDay(raw);
    if (!iso) continue;
    if (start == null || iso < start) start = iso;
    if (end == null || iso > end) end = iso;
  }
  if (start == null || end == null) return null;
  return { start, end };
}

function formatBankStatementDateRange(
  span: { start: string; end: string } | null,
): string | null {
  if (!span) return null;
  if (span.start === span.end) return span.start;
  return `${span.start} – ${span.end}`;
}

export function buildBankStatementSummary(
  format: BankCsvFormat,
  transactions: ParsedBankTransaction[],
  options?: {
    statement?: BankStatementMeta | null;
    multiStatement?: boolean;
    leftOut?: Pick<
      ParseBankCsvResult,
      "unreadRowCount" | "pendingRowCount" | "otherListRowCount"
    >;
    printedBalance?: BankCsvPrintedBalance | null;
  },
): BankStatementSummary {
  const txCount = transactions.length;

  const bookingSpan = bankStatementChronologicalSpan(
    transactions.map((t) => t.date),
  );
  // Official statement window when the file has both ends. Still earliest →
  // latest: a newest-first export must not print the later day on the left.
  const statementStart = bankStatementIsoDay(options?.statement?.periodStart);
  const statementEnd = bankStatementIsoDay(options?.statement?.periodEnd);
  const statementSpan =
    statementStart && statementEnd
      ? bankStatementChronologicalSpan([statementStart, statementEnd])
      : null;
  const span = statementSpan ?? bookingSpan;

  const income = transactions
    .filter((t) => t.flow === "income")
    .reduce((sum, t) => sum + t.amount, 0);
  const expense = transactions
    .filter((t) => t.flow === "expense")
    .reduce((sum, t) => sum + t.amount, 0);

  const isCamt = isCamtFormat(format);

  const badgeLabel = isCamt
    ? getCamtDisplayLabel(format)
    : format === "volksbank"
      ? "Volksbank / VR"
      : format === "sparkasse"
        ? "Sparkasse"
        : bankFormatLabel(format);

  const integrity = computeParseStatementIntegrity({
    transactions,
    statement: options?.statement,
    multiStatement: options?.multiStatement,
  });

  const benefitLine =
    integrity.status === "balanced"
      ? "Statement check balanced"
      : integrity.status === "gap"
        ? "Statement check needs attention"
        : isCamt
          ? "Richer data • Clean ISO dates • Better for statement checks"
          : "Bank data imported successfully";

  return {
    format,
    txCount,
    dateRangeStart: span?.start ?? null,
    dateRangeEnd: span?.end ?? null,
    dateRange: formatBankStatementDateRange(span),
    totalIncomeEur: Math.round(income * 100) / 100,
    totalExpenseEur: Math.round(expense * 100) / 100,
    isCamt,
    badgeLabel,
    benefitLine,
    integrity,
    periodStart:
      statementSpan?.start ?? options?.statement?.periodStart ?? null,
    periodEnd: statementSpan?.end ?? options?.statement?.periodEnd ?? null,
    iban: options?.statement?.iban ?? null,
    accountName: options?.statement?.accountName ?? null,
    institutionName: options?.statement?.institutionName ?? null,
    multiStatement: options?.multiStatement === true,
    printedBalance: options?.printedBalance ?? null,
    leftOut: {
      unread: options?.leftOut?.unreadRowCount ?? 0,
      pending: options?.leftOut?.pendingRowCount ?? 0,
      otherList: options?.leftOut?.otherListRowCount ?? 0,
    },
  };
}

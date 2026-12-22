/**
 * Deterministic internal-move detection for Istwerte.
 * Securities settlement, card settlement, own-account SEPA — not consumption.
 * Pure: no DB. Do not write Giro Wertpapierabrechnung into Logbook.
 */

import { isIlliquidAccountType } from "@/lib/captain/accounts/illiquid-shared";
import { isCashAccountType } from "@/lib/captain/accounts/logbook-defaults-shared";
import { bankBookingCategorizeText } from "@/lib/captain/budget/bank-booking-identity-shared";
import { isCashWithdrawalBookingText } from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import {
  BUDGET_ACCOUNT_TRANSFER_CATEGORY,
  isBudgetAccountTransferCategory,
} from "@/lib/captain/budget/budget-categories-shared";
import { normalizePayeeMatchText } from "@/lib/captain/budget/budget-rules-shared";
import { distinctiveAccountRuleNeedle } from "@/lib/captain/budget/budget-rules-starter-shared";
import { SAVINGS_BUDGET_CATEGORY } from "@/lib/captain/budget/savings-shared";

/** Same calendar day or the next — unique 1:1 only. */
export const INTERNAL_TRANSFER_MAX_DAY_GAP = 1;

/** High-precision purpose tokens — starter Autopilot + suggest clustering. */
export const INTERNAL_TRANSFER_SETTLEMENT_NEEDLES = [
  "wertpapierabrechnung",
  "effektenabrechnung",
  "depotabrechnung",
  "kartenabrechnung",
  "kreditkartenabrechnung",
  "visa abrechnung",
  "mastercard abrechnung",
  "umbuchung",
] as const;

const SECURITIES_SETTLEMENT_TEXT =
  /wertpapierabrechnung|wertpapierkauf|wertpapierverkauf|wp[\s.-]?abrechnung|depotabrechnung|effektenabrechnung|securities\s+settlement|stock\s+(?:purchase|sale)|stückzinsen|stueckzinsen/i;

const CARD_SETTLEMENT_TEXT =
  /credit card settlement|visa abrechnung|mastercard abrechnung|kartenabrechnung|kreditkartenabrechnung|kk-abrechnung|\bkkv\b/i;

const OWN_ACCOUNT_MOVE_TEXT =
  /umbuchung|kontowechsel|eigen(?:es)?\s*konto|eigene[s]?\s+(?:überweisung|ueberweisung)|internal account transfer/i;

export type ListedTransferAccount = {
  id?: string | null;
  name: string;
  accountType?: string | null;
  iban?: string | null;
  isActive?: boolean;
};

export type InternalTransferLeg = {
  id: string;
  date: string;
  amount: number;
  flow: "income" | "expense";
  accountId: string | null;
  category: string;
  payee: string;
  bankPayee?: string | null;
  transferPairId?: string | null;
  cleared?: boolean;
};

export function isSecuritiesSettlementBookingText(
  text: string | null | undefined,
): boolean {
  const raw = (text ?? "").trim();
  if (!raw) return false;
  return SECURITIES_SETTLEMENT_TEXT.test(raw);
}

export function isCardSettlementBookingText(
  text: string | null | undefined,
): boolean {
  const raw = (text ?? "").trim();
  if (!raw) return false;
  return CARD_SETTLEMENT_TEXT.test(raw);
}

export function isOwnAccountMoveBookingText(
  text: string | null | undefined,
): boolean {
  const raw = (text ?? "").trim();
  if (!raw) return false;
  return OWN_ACCOUNT_MOVE_TEXT.test(raw);
}

/** Purpose/Buchungstext that is an internal move, not household spend/income. */
export function bookingLooksLikeInternalTransfer(
  text: string | null | undefined,
): boolean {
  const raw = (text ?? "").trim();
  if (!raw) return false;
  return (
    isSecuritiesSettlementBookingText(raw) ||
    isCardSettlementBookingText(raw) ||
    isOwnAccountMoveBookingText(raw)
  );
}

export function settlementClusterNeedle(
  text: string | null | undefined,
): string | null {
  const hay = normalizePayeeMatchText(text ?? "");
  if (!hay) return null;
  for (const needle of INTERNAL_TRANSFER_SETTLEMENT_NEEDLES) {
    if (hay.includes(needle)) return needle;
  }
  return null;
}

export function isListedTransferAccountType(
  accountType: string | null | undefined,
): boolean {
  if (!accountType) return false;
  if (isIlliquidAccountType(accountType)) return false;
  return (
    isCashAccountType(accountType) ||
    accountType === "bank_portfolio" ||
    accountType === "loan" ||
    accountType === "other"
  );
}

export function listedTransferMatchAccounts(
  rows: readonly ListedTransferAccount[],
): ListedTransferAccount[] {
  return rows.filter(
    (row) =>
      row.isActive !== false &&
      isListedTransferAccountType(row.accountType) &&
      Boolean(row.name.trim()),
  );
}

function compactIban(value: string | null | undefined): string | null {
  const compact = (value ?? "").replace(/[\s-]/g, "").toUpperCase();
  if (compact.length < 15) return null;
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(compact)) return null;
  return compact;
}

/**
 * Counterpart or purpose names/IBAN a listed cash, card, or depot account.
 * Skips the host tape so "VR Bank …" on its own Giro does not steal fees.
 */
export function bookingMatchesListedAccount(
  text: string | null | undefined,
  accounts: readonly ListedTransferAccount[],
  options?: { hostAccountId?: string | null },
): boolean {
  const hay = normalizePayeeMatchText(bankBookingCategorizeText(text ?? ""));
  if (!hay) return false;
  const compactHay = hay.replace(/[\s-]/g, "").toUpperCase();
  const hostId = options?.hostAccountId?.trim() || null;

  for (const account of listedTransferMatchAccounts(accounts)) {
    const accountId = account.id?.trim() || null;
    if (hostId && accountId && accountId === hostId) continue;

    const iban = compactIban(account.iban);
    if (iban && compactHay.includes(iban)) return true;

    const needle = distinctiveAccountRuleNeedle(account.name);
    if (!needle) continue;
    if (hay.includes(needle)) return true;
  }
  return false;
}

/**
 * Ingest may retitle a paired leg to Kontotransfer.
 * Savings stays until the captain confirms. The 1-day gap is unchanged.
 */
export function isSilentInternalTransferRewriteCategory(
  category: string,
): boolean {
  const trimmed = category.trim();
  if (isBudgetAccountTransferCategory(trimmed)) return false;
  if (trimmed === SAVINGS_BUDGET_CATEGORY) return false;
  return true;
}

/** Istwerte leftover labels — listed-account match only runs on these. */
export function isInternalTransferLeftoverCategory(
  category: string,
  flow: "income" | "expense",
): boolean {
  const trimmed = category.trim();
  if (trimmed === "Miscellaneous" || trimmed === "Other") return true;
  if (flow === "income") {
    return trimmed === "Other Income" || trimmed === "Other income";
  }
  return false;
}

export function internalTransferCategoryForBooking(input: {
  text: string;
  flow: "income" | "expense";
  listedAccounts?: readonly ListedTransferAccount[];
  hostAccountId?: string | null;
}): typeof BUDGET_ACCOUNT_TRANSFER_CATEGORY | null {
  const text = input.text;
  if (isCashWithdrawalBookingText(text)) return null;
  if (bookingLooksLikeInternalTransfer(text)) {
    return BUDGET_ACCOUNT_TRANSFER_CATEGORY;
  }
  if (
    input.listedAccounts &&
    bookingMatchesListedAccount(text, input.listedAccounts, {
      hostAccountId: input.hostAccountId,
    })
  ) {
    return BUDGET_ACCOUNT_TRANSFER_CATEGORY;
  }
  return null;
}

function amountCents(amount: number): number {
  return Math.round(Math.abs(amount) * 100);
}

function dateDiffDays(a: string, b: string): number | null {
  const da = Date.parse(`${a.slice(0, 10)}T12:00:00`);
  const db = Date.parse(`${b.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(da) || Number.isNaN(db)) return null;
  return Math.abs(Math.round((da - db) / 86_400_000));
}

export function internalTransferLegSearchText(
  row: InternalTransferLeg,
): string {
  return bankBookingCategorizeText(row.bankPayee?.trim() || row.payee);
}

export function internalTransferLegEligible(
  row: InternalTransferLeg,
  listedAccounts: readonly ListedTransferAccount[] = [],
): boolean {
  if (!row.id.trim()) return false;
  if (row.cleared) return false;
  if (row.transferPairId?.trim()) return false;
  if (!row.accountId?.trim()) return false;
  if (!(row.amount > 0) || !Number.isFinite(row.amount)) return false;
  const text = internalTransferLegSearchText(row);
  if (isCashWithdrawalBookingText(text)) return false;
  if (isBudgetAccountTransferCategory(row.category)) return true;
  if (bookingLooksLikeInternalTransfer(text)) return true;
  return bookingMatchesListedAccount(text, listedAccounts, {
    hostAccountId: row.accountId,
  });
}

/**
 * Unique unmatched opposite-flow legs on different accounts, same cents, ±1 day.
 * Does not set transferPairId — that column is CSV/AIS reconcile keep/drop.
 */
export function findUniqueInternalTransferPairs(
  rows: readonly InternalTransferLeg[],
  listedAccounts: readonly ListedTransferAccount[] = [],
): { from: InternalTransferLeg; to: InternalTransferLeg }[] {
  const expenses: InternalTransferLeg[] = [];
  const incomes: InternalTransferLeg[] = [];
  for (const row of rows) {
    if (!internalTransferLegEligible(row, listedAccounts)) continue;
    if (row.flow === "expense") expenses.push(row);
    else if (row.flow === "income") incomes.push(row);
  }
  if (expenses.length === 0 || incomes.length === 0) return [];

  const incomeMatches = new Map<string, InternalTransferLeg[]>();
  for (const expense of expenses) {
    const matches: InternalTransferLeg[] = [];
    for (const income of incomes) {
      if (expense.id === income.id) continue;
      if (expense.accountId === income.accountId) continue;
      if (amountCents(expense.amount) !== amountCents(income.amount)) continue;
      const gap = dateDiffDays(expense.date, income.date);
      if (gap == null || gap > INTERNAL_TRANSFER_MAX_DAY_GAP) continue;
      matches.push(income);
    }
    if (matches.length === 1 && matches[0]) {
      incomeMatches.set(expense.id, matches);
    }
  }
  if (incomeMatches.size === 0) return [];

  const expenseByIncome = new Map<string, string[]>();
  for (const [expenseId, matches] of incomeMatches) {
    const incomeId = matches[0]?.id;
    if (!incomeId) continue;
    const bucket = expenseByIncome.get(incomeId) ?? [];
    bucket.push(expenseId);
    expenseByIncome.set(incomeId, bucket);
  }

  const unique: { from: InternalTransferLeg; to: InternalTransferLeg }[] = [];
  for (const expense of expenses) {
    const matches = incomeMatches.get(expense.id);
    const income = matches?.[0];
    if (!income) continue;
    if ((expenseByIncome.get(income.id) ?? []).length !== 1) continue;
    unique.push({ from: expense, to: income });
  }
  unique.sort((a, b) => {
    const dateCmp = a.from.date.localeCompare(b.from.date);
    if (dateCmp !== 0) return dateCmp;
    return a.from.id.localeCompare(b.from.id);
  });
  return unique;
}

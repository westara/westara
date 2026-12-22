/**
 * Own-account transfer proposals. Pure: no DB, no IBAN, no payee text.
 * A match is a unique opposite booking on two of the household's own
 * accounts, same cents, within one day. The captain confirms before any
 * category changes. Counterparty IBAN fingerprints are not part of this.
 */

import {
  BUDGET_ACCOUNT_TRANSFER_CATEGORY,
  isBudgetAccountTransferCategory,
} from "@/lib/captain/budget/budget-categories-shared";
import {
  INTERNAL_TRANSFER_MAX_DAY_GAP,
  type ListedTransferAccount,
  listedTransferMatchAccounts,
} from "@/lib/captain/budget/budget-internal-transfer-shared";
import { resolveSavingsAccount } from "@/lib/captain/budget/savings-shared";

/** Stored expense label for reserves. Same string as the CFO pack. */
export const OWN_TRANSFER_SAVINGS_CATEGORY = "Savings";

/** How many bookings one confirm may switch. The rest stay listed. */
export const OWN_TRANSFER_APPLY_CAP = 80;

/** How many bookings the open pair list shows. The card count is the full pair. */
export const OWN_TRANSFER_DETAIL_LIMIT = 20;

export const OWN_TRANSFER_DISMISS_DAYS = 90;

const PAIR_KEY_RE =
  /^([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}):([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i;

const IBAN_NAME_RE = /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/;

export type OwnTransferProposalLeg = {
  id: string;
  date: string;
  amount: number;
  flow: "income" | "expense";
  accountId: string | null;
  category: string;
  cleared?: boolean;
  transferPairId?: string | null;
};

export type OwnTransferProposalAccount = {
  id: string;
  name: string;
  accountType?: string | null;
  productKind?: string | null;
  isActive?: boolean;
};

export type OwnTransferProposalLine = {
  id: string;
  date: string;
  amount: number;
  flow: "income" | "expense";
  category: string;
  accountName: string;
};

export type OwnTransferProposalGroup = {
  pairKey: string;
  fromAccountId: string;
  toAccountId: string;
  fromAccountName: string;
  toAccountName: string;
  count: number;
  savingsConflict: boolean;
  lines: OwnTransferProposalLine[];
};

export type OwnTransferProposalCard = {
  pairKey: string;
  fromAccountName: string;
  toAccountName: string;
  count: number;
  savingsConflict: boolean;
};

export type OwnTransferDismissal = {
  pairKey: string;
  until: string;
};

export type OwnTransferApplyChange = {
  transactionId: string;
  fromCategory: string;
  fromFlow: "income" | "expense";
  toCategory: typeof BUDGET_ACCOUNT_TRANSFER_CATEGORY;
  toFlow: "income" | "expense";
};

export function addIsoDays(iso: string, days: number): string {
  const day = iso.trim().slice(0, 10);
  const ms = Date.parse(`${day}T12:00:00Z`);
  if (Number.isNaN(ms)) return day;
  return new Date(ms + days * 86_400_000).toISOString().slice(0, 10);
}

/** Thirteen calendar months before today, inclusive of that start date. */
export function ownTransferLookbackStart(todayIso: string): string {
  const day = todayIso.trim().slice(0, 10);
  const [year, month, date] = day.split("-").map(Number);
  if (!year || !month || !date) return day;
  const cursor = new Date(Date.UTC(year, month - 1, date));
  cursor.setUTCMonth(cursor.getUTCMonth() - 13);
  return cursor.toISOString().slice(0, 10);
}

export function parseOwnTransferPairKey(
  value: string,
): { fromAccountId: string; toAccountId: string } | null {
  const match = PAIR_KEY_RE.exec(value.trim());
  if (!match?.[1] || !match[2]) return null;
  if (match[1].toLowerCase() === match[2].toLowerCase()) return null;
  return {
    fromAccountId: match[1].toLowerCase(),
    toAccountId: match[2].toLowerCase(),
  };
}

export function ownTransferPairKey(
  fromAccountId: string,
  toAccountId: string,
): string | null {
  const parsed = parseOwnTransferPairKey(`${fromAccountId}:${toAccountId}`);
  if (!parsed) return null;
  return `${parsed.fromAccountId}:${parsed.toAccountId}`;
}

/** Savings, Tagesgeld, Festgeld, Bauspar, or a depot account. */
export function isOwnSavingsAccount(account: {
  accountType?: string | null;
  name?: string | null;
  productKind?: string | null;
  savingsAccount?: boolean | null;
  statementBook?: boolean | null;
}): boolean {
  return resolveSavingsAccount(account);
}

/** Account titles shown on the card. A bare IBAN becomes its last four. */
export function publicOwnTransferAccountName(name: string): string {
  const clipped = name.trim().replace(/\s+/g, " ");
  const compact = clipped.replace(/[\s-]/g, "").toUpperCase();
  if (IBAN_NAME_RE.test(compact)) return `··${compact.slice(-4)}`;
  if (clipped.length <= 80) return clipped;
  return `${clipped.slice(0, 79)}…`;
}

export function isOwnTransferSavingsCategory(category: string): boolean {
  return category.trim() === OWN_TRANSFER_SAVINGS_CATEGORY;
}

function amountCents(amount: number): number {
  return Math.round(Math.abs(amount) * 100);
}

function dateDiffDays(a: string, b: string): number | null {
  const da = Date.parse(`${a.slice(0, 10)}T12:00:00Z`);
  const db = Date.parse(`${b.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(da) || Number.isNaN(db)) return null;
  return Math.abs(Math.round((da - db) / 86_400_000));
}

function eligibleLeg(
  leg: OwnTransferProposalLeg,
  accountIds: ReadonlySet<string>,
  onOrAfter: string | null,
): boolean {
  if (!leg.id.trim()) return false;
  const accountId = leg.accountId?.trim().toLowerCase() ?? "";
  if (!accountId || !accountIds.has(accountId)) return false;
  if (leg.cleared) return false;
  if (leg.transferPairId?.trim()) return false;
  if (!(leg.amount > 0) || !Number.isFinite(leg.amount)) return false;
  const day = leg.date.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  if (onOrAfter && day < onOrAfter) return false;
  return true;
}

function accountById(
  accounts: readonly OwnTransferProposalAccount[],
): Map<string, OwnTransferProposalAccount> {
  const listed = listedTransferMatchAccounts(
    accounts as readonly ListedTransferAccount[],
  );
  const allowed = new Set(
    listed
      .map((row) => row.id?.trim().toLowerCase() ?? "")
      .filter((id) => id.length > 0),
  );
  const map = new Map<string, OwnTransferProposalAccount>();
  for (const account of accounts) {
    const id = account.id.trim().toLowerCase();
    if (!id || !allowed.has(id)) continue;
    map.set(id, account);
  }
  return map;
}

export function planOwnAccountTransferProposals(input: {
  legs: readonly OwnTransferProposalLeg[];
  accounts: readonly OwnTransferProposalAccount[];
  onOrAfter?: string;
  dismissals?: readonly OwnTransferDismissal[];
  todayIso?: string;
}): OwnTransferProposalGroup[] {
  const accounts = accountById(input.accounts);
  const onOrAfter = input.onOrAfter?.trim().slice(0, 10) || null;
  const hidden = activeOwnTransferDismissalKeys(
    input.dismissals ?? [],
    input.todayIso?.trim().slice(0, 10) || null,
  );
  const expenses: OwnTransferProposalLeg[] = [];
  const incomes: OwnTransferProposalLeg[] = [];
  for (const leg of input.legs) {
    if (!eligibleLeg(leg, new Set(accounts.keys()), onOrAfter)) continue;
    if (leg.flow === "expense") expenses.push(leg);
    else incomes.push(leg);
  }

  const incomeMatches = new Map<string, OwnTransferProposalLeg[]>();
  for (const expense of expenses) {
    const matches: OwnTransferProposalLeg[] = [];
    for (const income of incomes) {
      if (expense.id === income.id) continue;
      if (
        expense.accountId?.trim().toLowerCase() ===
        income.accountId?.trim().toLowerCase()
      ) {
        continue;
      }
      if (amountCents(expense.amount) !== amountCents(income.amount)) continue;
      const gap = dateDiffDays(expense.date, income.date);
      if (gap == null || gap > INTERNAL_TRANSFER_MAX_DAY_GAP) continue;
      matches.push(income);
    }
    if (matches.length === 1 && matches[0]) {
      incomeMatches.set(expense.id, matches);
    }
  }

  const expenseByIncome = new Map<string, string[]>();
  for (const [expenseId, matches] of incomeMatches) {
    const incomeId = matches[0]?.id;
    if (!incomeId) continue;
    const bucket = expenseByIncome.get(incomeId) ?? [];
    bucket.push(expenseId);
    expenseByIncome.set(incomeId, bucket);
  }

  const groups = new Map<string, OwnTransferProposalGroup>();
  for (const expense of expenses) {
    const income = incomeMatches.get(expense.id)?.[0];
    if (!income) continue;
    if ((expenseByIncome.get(income.id) ?? []).length !== 1) continue;
    if (
      isBudgetAccountTransferCategory(expense.category) &&
      isBudgetAccountTransferCategory(income.category)
    ) {
      continue;
    }
    const fromId = expense.accountId?.trim().toLowerCase() ?? "";
    const toId = income.accountId?.trim().toLowerCase() ?? "";
    const pairKey = ownTransferPairKey(fromId, toId);
    if (!pairKey || hidden.has(pairKey)) continue;
    const fromAccount = accounts.get(fromId);
    const toAccount = accounts.get(toId);
    if (!fromAccount || !toAccount) continue;

    const expenseLine = lineFromLeg(expense, fromAccount);
    const incomeLine = lineFromLeg(income, toAccount);
    const savingsConflict =
      isOwnTransferSavingsCategory(expense.category) ||
      isOwnTransferSavingsCategory(income.category) ||
      isOwnSavingsAccount(toAccount);

    const existing = groups.get(pairKey);
    if (existing) {
      existing.lines.push(expenseLine, incomeLine);
      existing.count = existing.lines.length;
      existing.savingsConflict = existing.savingsConflict || savingsConflict;
      continue;
    }
    groups.set(pairKey, {
      pairKey,
      fromAccountId: fromId,
      toAccountId: toId,
      fromAccountName: publicOwnTransferAccountName(fromAccount.name),
      toAccountName: publicOwnTransferAccountName(toAccount.name),
      count: 2,
      savingsConflict,
      lines: [expenseLine, incomeLine],
    });
  }

  const listed = [...groups.values()];
  for (const group of listed) {
    group.lines.sort((a, b) => {
      const dateCmp = a.date.localeCompare(b.date);
      if (dateCmp !== 0) return dateCmp;
      return a.id.localeCompare(b.id);
    });
  }
  listed.sort((a, b) => {
    if (a.savingsConflict !== b.savingsConflict) {
      return a.savingsConflict ? -1 : 1;
    }
    if (a.count !== b.count) return b.count - a.count;
    return a.pairKey.localeCompare(b.pairKey);
  });
  return listed;
}

function lineFromLeg(
  leg: OwnTransferProposalLeg,
  account: OwnTransferProposalAccount,
): OwnTransferProposalLine {
  return {
    id: leg.id,
    date: leg.date.trim().slice(0, 10),
    amount: Math.abs(leg.amount),
    flow: leg.flow,
    category: leg.category,
    accountName: publicOwnTransferAccountName(account.name),
  };
}

export function toOwnTransferProposalCard(
  group: OwnTransferProposalGroup,
): OwnTransferProposalCard {
  return {
    pairKey: group.pairKey,
    fromAccountName: group.fromAccountName,
    toAccountName: group.toAccountName,
    count: group.count,
    savingsConflict: group.savingsConflict,
  };
}

/**
 * Bookings shown when a pair is opened, newest first.
 * Includes a leg already marked as a transfer. The card count is this list.
 */
export function ownTransferDetailLines(
  lines: readonly OwnTransferProposalLine[],
  limit = OWN_TRANSFER_DETAIL_LIMIT,
): { lines: OwnTransferProposalLine[]; remaining: number } {
  const sorted = [...lines].sort((a, b) => {
    const dateCmp = b.date.localeCompare(a.date);
    if (dateCmp !== 0) return dateCmp;
    return a.id.localeCompare(b.id);
  });
  const cap = Math.max(0, limit);
  return {
    lines: sorted.slice(0, cap),
    remaining: Math.max(0, sorted.length - cap),
  };
}

/** Bookings a confirm will switch, newest first, capped. */
export function ownTransferApplySelection(
  lines: readonly OwnTransferProposalLine[],
): OwnTransferProposalLine[] {
  const pending = lines.filter(
    (line) => !isBudgetAccountTransferCategory(line.category),
  );
  pending.sort((a, b) => {
    const dateCmp = b.date.localeCompare(a.date);
    if (dateCmp !== 0) return dateCmp;
    return a.id.localeCompare(b.id);
  });
  return pending.slice(0, OWN_TRANSFER_APPLY_CAP);
}

export function ownTransferApplyChanges(
  lines: readonly OwnTransferProposalLine[],
): OwnTransferApplyChange[] {
  return ownTransferApplySelection(lines).map((line) => ({
    transactionId: line.id,
    fromCategory: line.category,
    fromFlow: line.flow,
    toCategory: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
    toFlow: line.flow,
  }));
}

export function normalizeOwnTransferDismissals(
  value: unknown,
): OwnTransferDismissal[] {
  if (!Array.isArray(value)) return [];
  const out: OwnTransferDismissal[] = [];
  for (const row of value) {
    if (!row || typeof row !== "object") continue;
    const pairKey = parseOwnTransferPairKey(
      String((row as { pairKey?: unknown }).pairKey ?? ""),
    );
    const until = String((row as { until?: unknown }).until ?? "")
      .trim()
      .slice(0, 10);
    if (!pairKey || !/^\d{4}-\d{2}-\d{2}$/.test(until)) continue;
    out.push({
      pairKey: `${pairKey.fromAccountId}:${pairKey.toAccountId}`,
      until,
    });
  }
  return out;
}

export function activeOwnTransferDismissalKeys(
  rows: readonly OwnTransferDismissal[],
  todayIso: string | null,
): Set<string> {
  if (!todayIso) return new Set();
  const active = new Set<string>();
  for (const row of rows) {
    if (row.until >= todayIso) active.add(row.pairKey);
  }
  return active;
}

/** Hide this account pair for 90 days and drop expired rows. */
export function withOwnTransferDismissal(
  rows: readonly OwnTransferDismissal[],
  pairKey: string,
  todayIso: string,
): OwnTransferDismissal[] {
  const parsed = parseOwnTransferPairKey(pairKey);
  const today = todayIso.trim().slice(0, 10);
  if (!parsed || !/^\d{4}-\d{2}-\d{2}$/.test(today)) {
    return normalizeOwnTransferDismissals(rows);
  }
  const key = `${parsed.fromAccountId}:${parsed.toAccountId}`;
  const until = addIsoDays(today, OWN_TRANSFER_DISMISS_DAYS);
  const kept = normalizeOwnTransferDismissals(rows).filter(
    (row) => row.pairKey !== key && row.until >= today,
  );
  kept.push({ pairKey: key, until });
  kept.sort(
    (a, b) =>
      a.until.localeCompare(b.until) || a.pairKey.localeCompare(b.pairKey),
  );
  return kept.slice(-200);
}

/**
 * One savings actual. Client-safe: no DB, no server-only.
 * Own-account moves stay Kontotransfer. Money leaving to an untracked
 * savings destination stays category Savings. The Sparen line adds
 * Kontotransfer legs on accounts flagged or guessed as Sparkonto.
 */

import { isBudgetAccountTransferCategory } from "@/lib/captain/budget/budget-categories-shared";

/** Stored expense label for reserves. Same string as the CFO pack. */
export const SAVINGS_BUDGET_CATEGORY = "Savings";

/** Suggestion window. Ingest auto-rewrite stays on the 1-day gap. */
export const SAVINGS_PAIR_MAX_DAY_GAP = 3;

export type SavingsAccountRef = {
  id: string;
  name?: string | null;
  accountType?: string | null;
  productKind?: string | null;
  /** Null means guess from type and name. True or false wins. */
  savingsAccount?: boolean | null;
  /** Ending-value depot. The guess does not treat it as a Sparkonto. */
  statementBook?: boolean | null;
};

export type SavingsBooking = {
  id: string;
  date: string;
  amount: number;
  flow: "income" | "expense";
  accountId?: string | null;
  category?: string | null;
  cleared?: boolean;
  transferPairId?: string | null;
};

export type SavingsActualParts = {
  categoryAmount: number;
  ownAccountAmount: number;
  actual: number;
};

export const EMPTY_SAVINGS_PARTS: SavingsActualParts = {
  categoryAmount: 0,
  ownAccountAmount: 0,
  actual: 0,
};

export type SavingsSuggestionGroup = {
  pairKey: string;
  toAccountId: string;
  toAccountLabel: string;
  leadExpenseId: string;
  leadIncomeId: string;
  similarExpenseIds: string[];
  similarIncomeIds: string[];
};

export type SavingsLineView = {
  actual: number;
  variance: number;
  spentPct: number | null;
  showTip: boolean;
  categoryAmount: number;
  ownAccountAmount: number;
};

const SAVINGS_NAME_PARTS = [
  "tagesgeld",
  "festgeld",
  "sparkonto",
  "sparbuch",
  "bauspar",
  "savings",
  "termineinlage",
  "sparen",
] as const;

const SAVINGS_PRODUCTS = new Set([
  "savings",
  "tagesgeld",
  "sparkonto",
  "bausparen",
  "festgeld",
  "term",
  "termineinlage",
  "depot",
]);

const LABEL_PARTS: readonly { part: string; label: string }[] = [
  { part: "tagesgeld", label: "Tagesgeld" },
  { part: "festgeld", label: "Festgeld" },
  { part: "bauspar", label: "Bausparen" },
  { part: "depot", label: "Depot" },
  { part: "sparkonto", label: "Sparkonto" },
  { part: "sparbuch", label: "Sparkonto" },
  { part: "termineinlage", label: "Sparkonto" },
  { part: "savings", label: "Sparkonto" },
  { part: "sparen", label: "Sparkonto" },
];

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function amountCents(amount: number): number {
  return Math.round(Math.abs(amount) * 100);
}

function dayGap(a: string, b: string): number | null {
  const da = Date.parse(`${a.slice(0, 10)}T12:00:00Z`);
  const db = Date.parse(`${b.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(da) || Number.isNaN(db)) return null;
  return Math.abs(Math.round((da - db) / 86_400_000));
}

function accountKey(id: string | null | undefined): string {
  return id?.trim().toLowerCase() ?? "";
}

/**
 * Name or product looks like a savings pot (Tagesgeld, Festgeld, Sparkonto).
 * A bare depot does not match. The Sparquote guess still treats a trade depot
 * as savings; an ending-value book does not. Goal linking does not use this.
 */
export function savingsPotNameMatch(account: {
  name?: string | null;
  productKind?: string | null;
}): boolean {
  const product = account.productKind?.trim().toLowerCase() ?? "";
  if (product && product !== "depot" && SAVINGS_PRODUCTS.has(product)) {
    return true;
  }
  const name = (account.name ?? "").toLowerCase();
  return SAVINGS_NAME_PARTS.some((part) => name.includes(part));
}

/** Every app language, plus the usual other names for the same account. */
const CURRENT_ACCOUNT_NAME_PARTS = [
  "giro",
  "gehaltskonto",
  "lohnkonto",
  "kontokorrent",
  "checking",
  "current account",
  "lønkonto",
  "τρεχούμενος",
  "cuenta corriente",
  "compte courant",
  "conto corrente",
  "betaalrekening",
  "rachunek bieżący",
  "conta à ordem",
  "conta corrente",
  "текущий счёт",
  "текущий счет",
] as const;

/** Named like a current account ("ING Girokonto"). A savings name wins. */
export function currentAccountNameMatch(account: {
  name?: string | null;
}): boolean {
  const name = (account.name ?? "")
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .toLowerCase();
  return (
    !savingsPotNameMatch({ name }) &&
    CURRENT_ACCOUNT_NAME_PARTS.some((part) => name.includes(part))
  );
}

/** Guess only. A stored true or false is applied by resolveSavingsAccount. */
export function guessSavingsAccount(account: {
  accountType?: string | null;
  name?: string | null;
  productKind?: string | null;
  statementBook?: boolean | null;
}): boolean {
  if (account.statementBook === true) return false;
  if (account.accountType === "bank_portfolio") return true;
  const product = account.productKind?.trim().toLowerCase() ?? "";
  if (product && SAVINGS_PRODUCTS.has(product)) return true;
  const name = (account.name ?? "").toLowerCase();
  return SAVINGS_NAME_PARTS.some((part) => name.includes(part));
}

/** Stored true/false wins. Null uses the guess. Explicit false wins on a depot. */
export function resolveSavingsAccount(account: {
  accountType?: string | null;
  name?: string | null;
  productKind?: string | null;
  savingsAccount?: boolean | null;
  statementBook?: boolean | null;
}): boolean {
  if (account.savingsAccount === true) return true;
  if (account.savingsAccount === false) return false;
  return guessSavingsAccount(account);
}

/**
 * The Sparkonto switch in the account form. A new cash account starts ticked,
 * one named like a current account does not (2026-12-28). The captain can
 * change it before saving. Portemonnaie is cash in hand and has no switch. A
 * stored account keeps the guess.
 */
export function formSavingsAccount(
  account: Parameters<typeof resolveSavingsAccount>[0] & {
    asPortemonnaie?: boolean;
  },
  mode: "create" | "edit",
): boolean {
  if (
    mode === "create" &&
    account.savingsAccount == null &&
    account.accountType === "bank_cash"
  ) {
    return account.asPortemonnaie !== true && !currentAccountNameMatch(account);
  }
  return resolveSavingsAccount(account);
}

export function savingsPeriodWindow(
  year: number,
  month: number | null,
): { from: string; to: string } {
  if (month == null) {
    return { from: `${year}-01-01`, to: `${year}-12-31` };
  }
  const mm = String(month).padStart(2, "0");
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    from: `${year}-${mm}-01`,
    to: `${year}-${mm}-${String(last).padStart(2, "0")}`,
  };
}

/**
 * categoryAmount: Savings expenses in the window (not Kontotransfer).
 * ownAccountAmount: Kontotransfer income on a Sparkonto minus Kontotransfer
 * expense on a Sparkonto. The other leg is not counted.
 */
export function savingsActualParts(input: {
  bookings: readonly SavingsBooking[];
  accounts: readonly SavingsAccountRef[];
  from: string;
  to: string;
}): SavingsActualParts {
  const from = input.from.slice(0, 10);
  const to = input.to.slice(0, 10);
  const savingsIds = new Set(
    input.accounts
      .filter((account) => resolveSavingsAccount(account))
      .map((account) => accountKey(account.id))
      .filter(Boolean),
  );
  let categoryAmount = 0;
  let ownAccountAmount = 0;
  for (const row of input.bookings) {
    const date = row.date.slice(0, 10);
    if (date < from || date > to) continue;
    if (!Number.isFinite(row.amount)) continue;
    const category = row.category?.trim() ?? "";
    if (row.flow === "expense" && category === SAVINGS_BUDGET_CATEGORY) {
      categoryAmount += row.amount;
      continue;
    }
    if (!isBudgetAccountTransferCategory(category)) continue;
    const id = accountKey(row.accountId);
    if (!id || !savingsIds.has(id)) continue;
    if (row.flow === "income") ownAccountAmount += row.amount;
    else if (row.flow === "expense") ownAccountAmount -= row.amount;
  }
  categoryAmount = round2(categoryAmount);
  ownAccountAmount = round2(ownAccountAmount);
  return {
    categoryAmount,
    ownAccountAmount,
    actual: round2(categoryAmount + ownAccountAmount),
  };
}

/** Sparquote numerator. Null when income is not positive. One decimal. */
export function savingsRateFromActual(
  actual: number,
  income: number,
): number | null {
  if (!(income > 0)) return null;
  return Math.round((actual / income) * 1000) / 10;
}

/** Sparen expense line shows the combined actual. Every other line stays stored. */
export function savingsCategoryDisplayActual(
  category: string,
  flow: string,
  storedActual: number,
  parts: SavingsActualParts | null | undefined,
): number {
  if (
    parts &&
    flow === "expense" &&
    category.trim() === SAVINGS_BUDGET_CATEGORY
  ) {
    return parts.actual;
  }
  return storedActual;
}

/** Ist, variance, and of-plan for one category row. Section totals stay stored. */
export function savingsCategoryLineView(input: {
  category: string;
  flow: string;
  planned: number;
  storedActual: number;
  storedVariance: number;
  storedSpentPct: number | null;
  parts?: SavingsActualParts | null;
}): SavingsLineView {
  const useParts =
    input.parts != null &&
    input.flow === "expense" &&
    input.category.trim() === SAVINGS_BUDGET_CATEGORY;
  if (!useParts || !input.parts) {
    return {
      actual: input.storedActual,
      variance: input.storedVariance,
      spentPct: input.storedSpentPct,
      showTip: false,
      categoryAmount: 0,
      ownAccountAmount: 0,
    };
  }
  const actual = input.parts.actual;
  const planned = input.planned;
  return {
    actual,
    variance: round2(actual - planned),
    spentPct: planned > 0 ? Math.min(200, (actual / planned) * 100) : null,
    showTip: true,
    categoryAmount: input.parts.categoryAmount,
    ownAccountAmount: input.parts.ownAccountAmount,
  };
}

/** Tagesgeld, Festgeld, Depot, Bausparen, or Sparkonto. Else the account name. */
export function savingsSuggestionAccountLabel(
  name: string | null | undefined,
): string {
  const clipped = (name ?? "").trim().replace(/\s+/g, " ");
  const lower = clipped.toLowerCase();
  for (const row of LABEL_PARTS) {
    if (lower.includes(row.part)) return row.label;
  }
  if (clipped.length <= 80) return clipped || "Sparkonto";
  return `${clipped.slice(0, 79)}…`;
}

function savingsLegOpen(
  row: SavingsBooking,
  known: ReadonlySet<string>,
): boolean {
  if (!row.id.trim()) return false;
  if (row.cleared) return false;
  if (row.transferPairId?.trim()) return false;
  const id = accountKey(row.accountId);
  if (!id || !known.has(id)) return false;
  return row.amount > 0 && Number.isFinite(row.amount);
}

type SavingsPair = { expense: SavingsBooking; income: SavingsBooking };

function uniqueSavingsPairs(
  legs: readonly SavingsBooking[],
  known: ReadonlySet<string>,
): SavingsPair[] {
  const expenses: SavingsBooking[] = [];
  const incomes: SavingsBooking[] = [];
  for (const row of legs) {
    if (!savingsLegOpen(row, known)) continue;
    if (row.flow === "expense") {
      if (row.category?.trim() !== SAVINGS_BUDGET_CATEGORY) continue;
      expenses.push(row);
    } else if (row.flow === "income") {
      incomes.push(row);
    }
  }
  const incomeMatches = new Map<string, SavingsBooking[]>();
  for (const expense of expenses) {
    const matches: SavingsBooking[] = [];
    for (const income of incomes) {
      if (expense.id === income.id) continue;
      if (accountKey(expense.accountId) === accountKey(income.accountId)) {
        continue;
      }
      if (amountCents(expense.amount) !== amountCents(income.amount)) continue;
      const gap = dayGap(expense.date, income.date);
      if (gap == null || gap > SAVINGS_PAIR_MAX_DAY_GAP) continue;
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
  const unique: SavingsPair[] = [];
  for (const expense of expenses) {
    const income = incomeMatches.get(expense.id)?.[0];
    if (!income) continue;
    if ((expenseByIncome.get(income.id) ?? []).length !== 1) continue;
    unique.push({ expense, income });
  }
  return unique;
}

/**
 * Savings expenses with one opposite income on another household account,
 * same cents, within 3 days. Nothing is written. Dismissed pair keys are hidden.
 */
export function planSavingsSuggestions(input: {
  legs: readonly SavingsBooking[];
  accounts: readonly SavingsAccountRef[];
  dismissedPairKeys?: readonly string[];
}): SavingsSuggestionGroup[] {
  const known = new Set(
    input.accounts.map((account) => accountKey(account.id)).filter(Boolean),
  );
  const names = new Map(
    input.accounts.map((account) => [
      accountKey(account.id),
      account.name ?? "",
    ]),
  );
  const hidden = new Set(
    (input.dismissedPairKeys ?? []).map((key) => key.trim().toLowerCase()),
  );
  const byPair = new Map<string, SavingsPair[]>();
  for (const pair of uniqueSavingsPairs(input.legs, known)) {
    const fromId = accountKey(pair.expense.accountId);
    const toId = accountKey(pair.income.accountId);
    const pairKey = `${fromId}:${toId}`;
    if (hidden.has(pairKey)) continue;
    const bucket = byPair.get(pairKey) ?? [];
    bucket.push(pair);
    byPair.set(pairKey, bucket);
  }
  const groups: SavingsSuggestionGroup[] = [];
  for (const [pairKey, pairs] of byPair) {
    pairs.sort((a, b) => {
      const dateCmp = b.expense.date.localeCompare(a.expense.date);
      if (dateCmp !== 0) return dateCmp;
      return b.expense.id.localeCompare(a.expense.id);
    });
    const lead = pairs[0];
    if (!lead) continue;
    const rest = pairs.slice(1);
    const toId = accountKey(lead.income.accountId);
    groups.push({
      pairKey,
      toAccountId: toId,
      toAccountLabel: savingsSuggestionAccountLabel(names.get(toId)),
      leadExpenseId: lead.expense.id,
      leadIncomeId: lead.income.id,
      similarExpenseIds: rest.map((pair) => pair.expense.id),
      similarIncomeIds: rest.map((pair) => pair.income.id),
    });
  }
  groups.sort((a, b) => {
    const leadA = input.legs.find((leg) => leg.id === a.leadExpenseId);
    const leadB = input.legs.find((leg) => leg.id === b.leadExpenseId);
    const dateCmp = (leadB?.date ?? "").localeCompare(leadA?.date ?? "");
    if (dateCmp !== 0) return dateCmp;
    return a.pairKey.localeCompare(b.pairKey);
  });
  return groups;
}

/** Ids this confirm may switch. "similar" is the same pair only, not the lead. */
export function savingsSuggestionApplyIds(
  group: SavingsSuggestionGroup,
  mode: "one" | "similar",
): { expenseId: string; incomeId: string }[] {
  if (mode === "one") {
    return [{ expenseId: group.leadExpenseId, incomeId: group.leadIncomeId }];
  }
  return group.similarExpenseIds.flatMap((expenseId, index) => {
    const incomeId = group.similarIncomeIds[index];
    if (!incomeId) return [];
    return [{ expenseId, incomeId }];
  });
}

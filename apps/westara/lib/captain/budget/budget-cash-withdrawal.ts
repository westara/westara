/**
 * ATM rule → one logbook deposit on the captain's cash account.
 * The Giro Actuals row stays the bank booking. Übersicht cash moves here.
 */

import "server-only";

import { and, eq, inArray, ne } from "drizzle-orm";

import { DomainError } from "@/lib/api/domain-error-shared";
import { assertDesignatedPortemonnaieNonNegative } from "@/lib/captain/budget/budget-cash-floor";
import { linkedAccountIds } from "@/lib/captain/budget/budget-cash-linked-accounts";
import { refreshWalletHoldingWithDb } from "@/lib/captain/budget/budget-cash-wallet-holdings";
import {
  berlinCashToday,
  type CashWalletLink,
} from "@/lib/captain/budget/budget-cash-wallet-shared";
import {
  cashTinApplyFromForBank,
  cashWithdrawalDepositAccount,
  cashWithdrawalLogbookExternalRef,
  isCashWithdrawalRuleNeedle,
  isCashWithdrawalSplitSource,
  isDesignatedPortemonnaie,
  isEligibleCashTinAccount,
} from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import { isBudgetAccountTransferCategory } from "@/lib/captain/budget/budget-categories-shared";
import {
  type BudgetRuleRow,
  findMatchingBudgetRule,
} from "@/lib/captain/budget/budget-rules-shared";
import {
  type BudgetSplitRole,
  budgetSplitRoleOf,
} from "@/lib/captain/budget/budget-split-shared";
import { defaultSymbolForAccountType } from "@/lib/captain/pricing/instrument-identity-shared";
import {
  finalizeLogbookAccountSymbols,
  insertLogbookTransactionInDb,
} from "@/lib/captain/reports/logbook-transactions-write";
import type { CaptainDb } from "@/lib/db";
import { cashWalletLinks } from "@/lib/db/cash-wallet-schema";
import { accounts, budgetRules, transactions } from "@/lib/db/domain-schema";
import { logger } from "@/lib/logger";

export type CashWithdrawalPostRow = {
  budgetTransactionId: string;
  accountId: string | null;
  date: string;
  amount: number;
  payee: string;
  bankPayee?: string | null;
  flow: "income" | "expense";
  cleared?: boolean;
  splitRole?: BudgetSplitRole | null;
  /** When set, deposit only for this rule — do not rematch the whole book. */
  ruleId?: string | null;
};

export type CashWithdrawalDeposit = {
  budgetTransactionId: string;
  logbookTransactionId: string;
  accountId: string;
  amount: number;
  date: string;
  name: string;
};

export type CashWithdrawalPostResult = {
  posted: number;
  /** New logbook rows this call inserted. Undo deletes these. */
  created: CashWithdrawalDeposit[];
  /** Budget rows whose cash rule matched and whose deposit is in place. */
  settledIds: string[];
  /** Cash-rule rows that were not deposited. Callers must not mark them as transfers. */
  blockedIds: string[];
  /**
   * Armed rows dated before the tin's link day. No deposit, and the Giro
   * line stays an expense. History is not rewritten.
   */
  heldIds: string[];
};

function isUniqueViolation(err: unknown): boolean {
  const seen = new Set<unknown>();
  let current: unknown = err;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    if ("code" in current && String(current.code) === "23505") return true;
    current = "cause" in current ? current.cause : undefined;
  }
  return false;
}

function num(value: string | number | null | undefined): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function mapRule(row: {
  id: string;
  payeeContains: string;
  amountMin: string | number | null;
  amountMax: string | number | null;
  displayPayee: string | null;
  destinationAccountId: string | null;
  category: string;
  flow: string;
  priority: number;
  createdAt: Date;
}): BudgetRuleRow {
  const flow = row.flow === "income" ? "income" : "expense";
  return {
    id: row.id,
    payeeContains: row.payeeContains,
    amountMin: num(row.amountMin),
    amountMax: num(row.amountMax),
    displayPayee: row.displayPayee,
    destinationAccountId: row.destinationAccountId,
    category: row.category,
    flow,
    priority: row.priority,
    lastAppliedAt: null,
    createdAt: row.createdAt.toISOString(),
  };
}

async function loadRules(
  db: CaptainDb,
  userId: string,
): Promise<BudgetRuleRow[]> {
  const rows = await db
    .select({
      id: budgetRules.id,
      payeeContains: budgetRules.payeeContains,
      amountMin: budgetRules.amountMin,
      amountMax: budgetRules.amountMax,
      displayPayee: budgetRules.displayPayee,
      destinationAccountId: budgetRules.destinationAccountId,
      category: budgetRules.category,
      flow: budgetRules.flow,
      priority: budgetRules.priority,
      createdAt: budgetRules.createdAt,
    })
    .from(budgetRules)
    .where(eq(budgetRules.userId, userId));
  return rows.map(mapRule);
}

/** Bargeld wallet links for this book (forward-only, one per bank account). */
export async function loadCashWalletLinks(
  db: CaptainDb,
  userId: string,
): Promise<CashWalletLink[]> {
  const rows = await db
    .select({
      id: cashWalletLinks.id,
      bankAccountId: cashWalletLinks.bankAccountId,
      walletAccountId: cashWalletLinks.walletAccountId,
      applyFrom: cashWalletLinks.applyFrom,
    })
    .from(cashWalletLinks)
    .where(eq(cashWalletLinks.userId, userId));
  return rows.map((row) => ({ ...row, applyFrom: String(row.applyFrom) }));
}

/**
 * Point this member's Giro links at the flagged tin from `today` on.
 * A link that already names the tin keeps its apply-from. Logbook rows stay.
 */
export async function retargetCashLinksToTin(
  db: CaptainDb,
  userId: string,
  tinId: string,
  today: string,
): Promise<void> {
  const day = today.slice(0, 10);
  const walletId = tinId.trim();
  if (!walletId || !day) return;
  await db
    .update(cashWalletLinks)
    .set({ walletAccountId: walletId, applyFrom: day })
    .where(
      and(
        eq(cashWalletLinks.userId, userId),
        ne(cashWalletLinks.walletAccountId, walletId),
      ),
    );
}

/** The flagged EUR tin, or null when this member has none. */
export async function loadDesignatedEurTin(
  db: CaptainDb,
  userId: string,
): Promise<{ id: string } | null> {
  const rows = await db
    .select({
      id: accounts.id,
      name: accounts.name,
      accountType: accounts.accountType,
      isActive: accounts.isActive,
      connectionStatus: accounts.connectionStatus,
      nativeCurrency: accounts.nativeCurrency,
      isPortemonnaie: accounts.isPortemonnaie,
    })
    .from(accounts)
    .where(
      and(
        eq(accounts.userId, userId),
        eq(accounts.isPortemonnaie, true),
        eq(accounts.accountType, "bank_cash"),
      ),
    );
  if (rows.length === 0) return null;
  const linked = await linkedAccountIds(
    db,
    userId,
    rows.map((row) => row.id),
  );
  const tin = rows.find((row) =>
    isDesignatedPortemonnaie({ ...row, hasBankLink: linked.has(row.id) }),
  );
  return tin ? { id: tin.id } : null;
}

/**
 * An armed ATM rule points at the flagged tin when one exists.
 * A stored cash account is kept only while there is no tin.
 * A spending needle stores no destination.
 */
export async function armedAtmDestinationAccountId(
  db: CaptainDb,
  userId: string,
  input: {
    payeeContains: string;
    category: string;
    destinationAccountId: string | null;
  },
): Promise<string | null> {
  if (
    !isCashWithdrawalRuleNeedle(input.payeeContains) ||
    !isBudgetAccountTransferCategory(input.category)
  ) {
    return null;
  }
  const tin = await loadDesignatedEurTin(db, userId);
  if (tin) return tin.id;
  return input.destinationAccountId?.trim() || null;
}

/**
 * Remember that this Giro feeds the tin from `today`. An existing link is
 * left alone (retarget owns those). No row for a date before the cut-off.
 */
async function ensureCashWalletLinkToTin(
  db: CaptainDb,
  userId: string,
  bankAccountId: string,
  tinId: string,
  today: string,
): Promise<void> {
  await db
    .insert(cashWalletLinks)
    .values({
      userId,
      bankAccountId,
      walletAccountId: tinId,
      applyFrom: today.slice(0, 10),
      walletCreated: false,
    })
    .onConflictDoNothing({
      target: [cashWalletLinks.userId, cashWalletLinks.bankAccountId],
    });
}

/** Reject a tin that is not manual cash the captain keeps. */
export async function assertEligibleCashTin(
  db: CaptainDb,
  userId: string,
  accountId: string,
  hostAccountIds: readonly string[] = [],
): Promise<void> {
  const [account] = await db
    .select({
      id: accounts.id,
      name: accounts.name,
      accountType: accounts.accountType,
      isActive: accounts.isActive,
      connectionStatus: accounts.connectionStatus,
      nativeCurrency: accounts.nativeCurrency,
    })
    .from(accounts)
    .where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)))
    .limit(1);
  if (!account) {
    throw new DomainError("INVALID_CASH_DESTINATION", {
      message: "Choose a manual cash account for this withdrawal",
    });
  }
  const linked = await linkedAccountIds(db, userId, [accountId]);
  const ok = isEligibleCashTinAccount(
    {
      id: account.id,
      name: account.name,
      accountType: account.accountType,
      isActive: account.isActive,
      connectionStatus: account.connectionStatus,
      nativeCurrency: account.nativeCurrency,
      hasBankLink: linked.has(account.id),
    },
    hostAccountIds,
  );
  if (!ok) {
    throw new DomainError("INVALID_CASH_DESTINATION", {
      message: "Choose a manual cash account for this withdrawal",
    });
  }
}

type RevealedCashRow = {
  id: string;
  accountId: string | null;
  date: string | Date;
  amount: string | number | null;
  payee: string;
  bankPayee: string | null;
  flow: string;
  cleared: boolean;
  splitRole: string | null;
};

/** Rows in this apply whose winning rule would move cash onto a tin. */
export function cashApplyPostRows(
  items: readonly { transactionId: string; ruleId: string }[],
  rules: readonly BudgetRuleRow[],
  revealed: ReadonlyMap<string, RevealedCashRow>,
): { rows: CashWithdrawalPostRow[]; cashItemIds: Set<string> } {
  const ruleById = new Map(rules.map((rule) => [rule.id, rule]));
  const rows: CashWithdrawalPostRow[] = [];
  const cashItemIds = new Set<string>();
  for (const item of items) {
    const rule = ruleById.get(item.ruleId);
    if (
      !isCashWithdrawalRuleNeedle(rule?.payeeContains) ||
      !isBudgetAccountTransferCategory(rule?.category ?? "")
    ) {
      continue;
    }
    const row = revealed.get(item.transactionId);
    if (!row) continue;
    cashItemIds.add(item.transactionId);
    const amount =
      typeof row.amount === "number" ? row.amount : Number(row.amount);
    rows.push({
      budgetTransactionId: row.id,
      accountId: row.accountId,
      date: String(row.date),
      amount: Number.isFinite(amount) ? amount : 0,
      payee: row.payee,
      bankPayee: row.bankPayee,
      flow: row.flow === "income" ? "income" : "expense",
      cleared: row.cleared,
      splitRole: budgetSplitRoleOf(row.splitRole),
      ruleId: item.ruleId,
    });
  }
  return { rows, cashItemIds };
}

/** Heal + prices, then rebuild every cash symbol on each touched wallet. */
async function projectTouchedWalletHoldings(
  db: CaptainDb,
  userId: string,
  touched: readonly { accountId: string; symbol: string }[],
): Promise<void> {
  await finalizeLogbookAccountSymbols(db, userId, touched);
  const seen = new Set<string>();
  for (const row of touched) {
    if (seen.has(row.accountId)) continue;
    seen.add(row.accountId);
    await refreshWalletHoldingWithDb(db, userId, row.accountId);
  }
}

const EMPTY_POST: CashWithdrawalPostResult = {
  posted: 0,
  created: [],
  settledIds: [],
  blockedIds: [],
  heldIds: [],
};

/**
 * Deposit the given ATM rows onto the cash-transfer rule that owns them.
 * Pass `ruleId` on a row to use that rule only (bulk apply). Otherwise the
 * highest-priority saved rule wins (import).
 */
export async function postMatchedCashWithdrawalTransfers(
  db: CaptainDb,
  userId: string,
  rows: readonly CashWithdrawalPostRow[],
  options?: { rules?: readonly BudgetRuleRow[] },
): Promise<CashWithdrawalPostResult> {
  const candidates = rows.filter((row) => {
    if (!row.budgetTransactionId.trim()) return false;
    if (row.cleared) return false;
    if (row.splitRole) return false;
    if (row.flow !== "expense") return false;
    if (!(row.amount > 0) || !Number.isFinite(row.amount)) return false;
    return Boolean(row.accountId?.trim());
  });
  if (candidates.length === 0) return EMPTY_POST;

  const rules = options?.rules
    ? [...options.rules]
    : await loadRules(db, userId);
  const ruleById = new Map(rules.map((rule) => [rule.id, rule]));
  const today = berlinCashToday();
  const tin = await loadDesignatedEurTin(db, userId);
  if (tin) await retargetCashLinksToTin(db, userId, tin.id, today);
  const walletLinks = await loadCashWalletLinks(db, userId);
  const planned: Array<{
    row: CashWithdrawalPostRow;
    destinationAccountId: string;
    label: string;
  }> = [];
  const blockedIds: string[] = [];
  const heldIds: string[] = [];
  for (const row of candidates) {
    const pinned = row.ruleId ? ruleById.get(row.ruleId) : null;
    const match =
      pinned ??
      findMatchingBudgetRule(rules, {
        payee: row.payee,
        amount: row.amount,
        flow: row.flow,
        bankPayee: row.bankPayee,
      });
    const ruleDestinationId = match?.destinationAccountId?.trim() ?? "";
    const bookingDate = row.date.slice(0, 10);
    const bankId = row.accountId?.trim() ?? "";
    const applyFrom =
      tin && bankId
        ? cashTinApplyFromForBank({
            links: walletLinks,
            bankAccountId: bankId,
            tinAccountId: tin.id,
            today,
          })
        : today;
    const armed = Boolean(
      match &&
        isCashWithdrawalRuleNeedle(match.payeeContains) &&
        isBudgetAccountTransferCategory(match.category),
    );
    if (armed && tin && bookingDate < applyFrom) {
      heldIds.push(row.budgetTransactionId);
      continue;
    }
    const destinationAccountId = cashWithdrawalDepositAccount({
      armed,
      bookingDate,
      tinAccountId: tin?.id,
      tinApplyFrom: tin ? applyFrom : null,
      ruleDestinationId,
    });
    if (!destinationAccountId || !match) continue;
    if (
      tin &&
      destinationAccountId === tin.id &&
      bankId &&
      bankId !== tin.id &&
      !walletLinks.some((link) => link.bankAccountId === bankId)
    ) {
      await ensureCashWalletLinkToTin(db, userId, bankId, tin.id, today);
      walletLinks.push({
        bankAccountId: bankId,
        walletAccountId: tin.id,
        applyFrom: today,
      });
    }
    if (destinationAccountId === row.accountId) {
      blockedIds.push(row.budgetTransactionId);
      continue;
    }
    planned.push({
      row,
      destinationAccountId,
      label: match?.displayPayee?.trim() || "Bargeldautomat",
    });
  }
  if (planned.length === 0) {
    return { ...EMPTY_POST, blockedIds, heldIds };
  }

  const destinationIds = [
    ...new Set(planned.map((item) => item.destinationAccountId)),
  ];
  const [accountRows, linked] = await Promise.all([
    db
      .select({
        id: accounts.id,
        name: accounts.name,
        accountType: accounts.accountType,
        isActive: accounts.isActive,
        connectionStatus: accounts.connectionStatus,
        nativeCurrency: accounts.nativeCurrency,
      })
      .from(accounts)
      .where(
        and(eq(accounts.userId, userId), inArray(accounts.id, destinationIds)),
      ),
    linkedAccountIds(db, userId, destinationIds),
  ]);
  const byId = new Map(accountRows.map((row) => [row.id, row]));
  const touched: { accountId: string; symbol: string }[] = [];
  const created: CashWithdrawalDeposit[] = [];
  const settledIds: string[] = [];

  for (const item of planned) {
    const account = byId.get(item.destinationAccountId);
    const eligible =
      account != null &&
      isEligibleCashTinAccount(
        {
          id: account.id,
          name: account.name,
          accountType: account.accountType,
          isActive: account.isActive,
          connectionStatus: account.connectionStatus,
          nativeCurrency: account.nativeCurrency,
          hasBankLink: linked.has(account.id),
        },
        [item.row.accountId ?? ""],
      );
    if (!account || !eligible) {
      blockedIds.push(item.row.budgetTransactionId);
      logger.warn("budget.cash_withdrawal.destination_skipped", {
        userId,
        budgetTransactionId: item.row.budgetTransactionId,
        destinationAccountId: item.destinationAccountId,
      });
      continue;
    }

    const externalRef = cashWithdrawalLogbookExternalRef(
      item.row.budgetTransactionId,
    );
    const existing = await db
      .select({
        id: transactions.id,
        accountId: transactions.accountId,
        symbol: transactions.symbol,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.externalRef, externalRef),
        ),
      );
    // A deposit already booked stays on that account. Do not move it.
    if (existing.length > 0) {
      settledIds.push(item.row.budgetTransactionId);
      continue;
    }

    const currency = account.nativeCurrency?.trim().toUpperCase() || "EUR";
    const amount = Math.abs(item.row.amount);
    const date = item.row.date.slice(0, 10);
    try {
      const logbookTransactionId = await insertLogbookTransactionInDb(
        db,
        userId,
        {
          accountId: item.destinationAccountId,
          symbol: defaultSymbolForAccountType(account.accountType, currency),
          name: item.label,
          transactionType: "transfer_in",
          transactionDate: date,
          quantity: amount,
          amountEur: amount,
          currency,
          externalRef,
          deferSideEffects: true,
        },
      );
      if (!logbookTransactionId) {
        blockedIds.push(item.row.budgetTransactionId);
        continue;
      }
      touched.push({ accountId: item.destinationAccountId, symbol: currency });
      created.push({
        budgetTransactionId: item.row.budgetTransactionId,
        logbookTransactionId,
        accountId: item.destinationAccountId,
        amount,
        date,
        name: item.label,
      });
      settledIds.push(item.row.budgetTransactionId);
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      settledIds.push(item.row.budgetTransactionId);
    }
  }

  await projectTouchedWalletHoldings(db, userId, touched);
  return {
    posted: created.length,
    created,
    settledIds,
    blockedIds,
    heldIds,
  };
}

/**
 * Bargeld saldo for one ATM booking. Unspent Kontentransfer stays as the
 * deposit; spending parts lower it. Unsplit restores the full withdrawal.
 */
export async function syncCashWithdrawalTinBalance(
  db: CaptainDb,
  userId: string,
  identity: {
    id: string;
    amount: number;
    date: string;
    payee: string | null;
    bankPayee: string | null;
    accountId: string | null;
  },
  unspent: number,
): Promise<void> {
  if (!isCashWithdrawalSplitSource(identity.payee, identity.bankPayee)) return;
  const externalRef = cashWithdrawalLogbookExternalRef(identity.id);
  const existing = await db
    .select({
      id: transactions.id,
      accountId: transactions.accountId,
      symbol: transactions.symbol,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.externalRef, externalRef),
      ),
    );
  const touched: { accountId: string; symbol: string }[] = [];
  const amount = Math.round(Math.max(0, unspent) * 100) / 100;
  if (amount <= 0) {
    for (const row of existing) {
      await db.delete(transactions).where(eq(transactions.id, row.id));
      touched.push({ accountId: row.accountId, symbol: row.symbol });
    }
    await projectTouchedWalletHoldings(db, userId, touched);
    await assertDesignatedPortemonnaieNonNegative(
      db,
      userId,
      touched.map((row) => row.accountId),
    );
    return;
  }

  const money = amount.toFixed(2);
  if (existing.length > 0) {
    const keep = existing[0];
    if (!keep) return;
    for (const row of existing.slice(1)) {
      await db.delete(transactions).where(eq(transactions.id, row.id));
      touched.push({ accountId: row.accountId, symbol: row.symbol });
    }
    await db
      .update(transactions)
      .set({
        quantity: money,
        amount: money,
        amountEur: money,
        price: "1",
        updatedAt: new Date(),
      })
      .where(eq(transactions.id, keep.id));
    touched.push({ accountId: keep.accountId, symbol: keep.symbol });
    await projectTouchedWalletHoldings(db, userId, touched);
    await assertDesignatedPortemonnaieNonNegative(
      db,
      userId,
      touched.map((row) => row.accountId),
    );
    return;
  }

  const rules = await loadRules(db, userId);
  const match = findMatchingBudgetRule(rules, {
    payee: identity.payee ?? "",
    amount: identity.amount,
    flow: "expense",
    bankPayee: identity.bankPayee,
  });
  const ruleDestinationId = match?.destinationAccountId?.trim() ?? "";
  const armed = Boolean(
    match &&
      isCashWithdrawalRuleNeedle(match.payeeContains) &&
      isBudgetAccountTransferCategory(match.category),
  );
  const today = berlinCashToday();
  const tin = await loadDesignatedEurTin(db, userId);
  const links = await loadCashWalletLinks(db, userId);
  const applyFrom =
    tin && identity.accountId
      ? cashTinApplyFromForBank({
          links,
          bankAccountId: identity.accountId,
          tinAccountId: tin.id,
          today,
        })
      : today;
  const destinationAccountId = cashWithdrawalDepositAccount({
    armed,
    bookingDate: identity.date,
    tinAccountId: tin?.id,
    tinApplyFrom: tin ? applyFrom : null,
    ruleDestinationId,
  });
  if (!destinationAccountId || destinationAccountId === identity.accountId) {
    logger.warn("budget.cash_withdrawal.tin_unlinked", {
      userId,
      budgetTransactionId: identity.id,
    });
    return;
  }
  const [account] = await db
    .select({
      id: accounts.id,
      name: accounts.name,
      accountType: accounts.accountType,
      isActive: accounts.isActive,
      connectionStatus: accounts.connectionStatus,
      nativeCurrency: accounts.nativeCurrency,
    })
    .from(accounts)
    .where(
      and(eq(accounts.userId, userId), eq(accounts.id, destinationAccountId)),
    )
    .limit(1);
  const linked = await linkedAccountIds(db, userId, [destinationAccountId]);
  if (
    !account ||
    !isEligibleCashTinAccount(
      {
        id: account.id,
        accountType: account.accountType,
        isActive: account.isActive,
        connectionStatus: account.connectionStatus,
        nativeCurrency: account.nativeCurrency,
        hasBankLink: linked.has(account.id),
      },
      [identity.accountId ?? ""],
    )
  ) {
    return;
  }
  const currency = account.nativeCurrency?.trim().toUpperCase() || "EUR";
  try {
    const logbookTransactionId = await insertLogbookTransactionInDb(
      db,
      userId,
      {
        accountId: destinationAccountId,
        symbol: defaultSymbolForAccountType(account.accountType, currency),
        name: match?.displayPayee?.trim() || "Bargeldautomat",
        transactionType: "transfer_in",
        transactionDate: identity.date.slice(0, 10),
        quantity: amount,
        amountEur: amount,
        currency,
        externalRef,
        deferSideEffects: true,
      },
    );
    if (!logbookTransactionId) return;
    await projectTouchedWalletHoldings(db, userId, [
      { accountId: destinationAccountId, symbol: currency },
    ]);
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
  }
}

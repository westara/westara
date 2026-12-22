import "server-only";

import { and, eq, gte, inArray, isNull, lte } from "drizzle-orm";
import { bankBookingCategorizeText } from "@/lib/captain/budget/bank-booking-identity-shared";
import { BUDGET_ACCOUNT_TRANSFER_CATEGORY } from "@/lib/captain/budget/budget-categories-shared";
import {
  findUniqueInternalTransferPairs,
  type InternalTransferLeg,
  internalTransferCategoryForBooking,
  isInternalTransferLeftoverCategory,
  isSilentInternalTransferRewriteCategory,
  type ListedTransferAccount,
} from "@/lib/captain/budget/budget-internal-transfer-shared";
import {
  revealBudgetTransactionRows,
  revealRowsAccountBookFields,
} from "@/lib/captain/crypto/household-envelope";
import type { CaptainDb } from "@/lib/db";
import { accounts, budgetTransactions } from "@/lib/db/domain-schema";
import {
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";

const LEFTOVER_HEAL_CATEGORIES = [
  "Miscellaneous",
  "Other",
  "Other Income",
  "Other income",
] as const;

function addIsoUtcDays(iso: string, days: number): string {
  const trimmed = iso.trim().slice(0, 10);
  const ms = Date.parse(`${trimmed}T12:00:00.000Z`);
  if (Number.isNaN(ms)) return trimmed;
  return new Date(ms + days * 86_400_000).toISOString().slice(0, 10);
}

export async function loadTransferMatchAccounts(
  db: CaptainDb,
  userId: string,
): Promise<ListedTransferAccount[]> {
  const rows = await db
    .select({
      id: accounts.id,
      name: accounts.name,
      accountType: accounts.accountType,
      isActive: accounts.isActive,
      iban: accounts.iban,
      householdId: accounts.householdId,
    })
    .from(accounts)
    .where(eq(accounts.userId, userId));
  const revealed = await revealRowsAccountBookFields(rows);
  return revealed.map((row) => ({
    id: row.id,
    name: row.name,
    accountType: row.accountType,
    isActive: row.isActive,
    iban: row.iban,
  }));
}

/** Konten visible to this actor (Me + household All) for own-account matching. */
export async function loadTransferMatchAccountsForActor(
  actorUserId: string,
): Promise<ListedTransferAccount[]> {
  try {
    const scope = await resolveHouseholdLedgerScope(actorUserId, {
      kind: "all",
    });
    if (scope.filterUserIds.length === 0) return [];
    return withHouseholdLedgerDb(scope, async (db) => {
      const out: ListedTransferAccount[] = [];
      for (const userId of scope.filterUserIds) {
        out.push(...(await loadTransferMatchAccounts(db, userId)));
      }
      return out;
    });
  } catch {
    return [];
  }
}

/**
 * Recategorize leftover Istwerte that are clearly internal moves.
 * Heals first-Holen Miscellaneous Wertpapierabrechnung on the next persist.
 */
export async function healLeftoverInternalTransferCategories(input: {
  db: CaptainDb;
  userId: string;
  listedAccounts: readonly ListedTransferAccount[];
}): Promise<{
  recategorizedIds: string[];
  rollupKeys: InternalTransferRollupKey[];
}> {
  const stored = await input.db
    .select({
      id: budgetTransactions.id,
      date: budgetTransactions.date,
      flow: budgetTransactions.flow,
      accountId: budgetTransactions.accountId,
      category: budgetTransactions.category,
      payee: budgetTransactions.payee,
      bankPayee: budgetTransactions.bankPayee,
    })
    .from(budgetTransactions)
    .where(
      and(
        eq(budgetTransactions.userId, input.userId),
        inArray(budgetTransactions.category, [...LEFTOVER_HEAL_CATEGORIES]),
        eq(budgetTransactions.cleared, false),
        isNull(budgetTransactions.transferPairId),
      ),
    );

  if (stored.length === 0) {
    return { recategorizedIds: [], rollupKeys: [] };
  }

  const revealed = await revealBudgetTransactionRows(stored);
  const recategorizedIds: string[] = [];
  const rollupKeys: InternalTransferRollupKey[] = [];
  const seenKeys = new Set<string>();

  for (const row of revealed) {
    const flow = row.flow === "income" ? "income" : "expense";
    if (!isInternalTransferLeftoverCategory(row.category, flow)) continue;
    const text = bankBookingCategorizeText(row.bankPayee?.trim() || row.payee);
    const transfer = internalTransferCategoryForBooking({
      text,
      flow,
      listedAccounts: input.listedAccounts,
      hostAccountId: row.accountId,
    });
    if (!transfer) continue;
    recategorizedIds.push(row.id);
    const date = String(row.date).slice(0, 10);
    const before = `${date}|${row.category}|${flow}`;
    if (!seenKeys.has(before)) {
      seenKeys.add(before);
      rollupKeys.push({ date, category: row.category, flow });
    }
    const after = `${date}|${BUDGET_ACCOUNT_TRANSFER_CATEGORY}|${flow}`;
    if (!seenKeys.has(after)) {
      seenKeys.add(after);
      rollupKeys.push({
        date,
        category: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
        flow,
      });
    }
  }

  if (recategorizedIds.length === 0) {
    return { recategorizedIds: [], rollupKeys: [] };
  }

  await input.db
    .update(budgetTransactions)
    .set({
      category: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(budgetTransactions.userId, input.userId),
        inArray(budgetTransactions.id, recategorizedIds),
      ),
    );

  return { recategorizedIds, rollupKeys };
}

export type InternalTransferRollupKey = {
  date: string;
  category: string;
  flow: "income" | "expense";
};

function toLeg(row: {
  id: string;
  date: string;
  amount: number;
  flow: string;
  accountId: string | null;
  category: string;
  payee: string;
  bankPayee?: string | null;
  transferPairId?: string | null;
  cleared?: boolean;
}): InternalTransferLeg {
  return {
    id: row.id,
    date: row.date.slice(0, 10),
    amount: row.amount,
    flow: row.flow === "income" ? "income" : "expense",
    accountId: row.accountId,
    category: row.category,
    payee: row.payee,
    bankPayee: row.bankPayee ?? null,
    transferPairId: row.transferPairId ?? null,
    cleared: row.cleared === true,
  };
}

/**
 * Recategorize unique opposite-flow listed-account pairs as Account transfer.
 * Does not write transferPairId (reconcile keep/drop). Only touches pairs that
 * include a newly created id so Holen cannot reshuffle old books.
 */
export async function applyUniqueInternalTransferPairsInDb(input: {
  db: CaptainDb;
  userId: string;
  created: readonly {
    id: string;
    date: string;
    amount: number;
    flow: string;
    accountId: string | null;
    category: string;
    payee: string;
    bankPayee?: string | null;
    transferPairId?: string | null;
    cleared?: boolean;
  }[];
  listedAccounts: readonly ListedTransferAccount[];
}): Promise<{
  recategorizedIds: string[];
  rollupKeys: InternalTransferRollupKey[];
}> {
  const created = input.created.filter((row) => row.id.trim());
  if (created.length === 0) {
    return { recategorizedIds: [], rollupKeys: [] };
  }

  const dates = created.map((row) => row.date.slice(0, 10)).sort();
  const windowStart = addIsoUtcDays(dates[0] ?? "", -1);
  const windowEnd = addIsoUtcDays(dates[dates.length - 1] ?? "", 1);

  const stored = await input.db
    .select({
      id: budgetTransactions.id,
      date: budgetTransactions.date,
      amount: budgetTransactions.amount,
      flow: budgetTransactions.flow,
      accountId: budgetTransactions.accountId,
      category: budgetTransactions.category,
      payee: budgetTransactions.payee,
      bankPayee: budgetTransactions.bankPayee,
      transferPairId: budgetTransactions.transferPairId,
      cleared: budgetTransactions.cleared,
    })
    .from(budgetTransactions)
    .where(
      and(
        eq(budgetTransactions.userId, input.userId),
        gte(budgetTransactions.date, windowStart),
        lte(budgetTransactions.date, windowEnd),
        eq(budgetTransactions.cleared, false),
        isNull(budgetTransactions.transferPairId),
      ),
    );

  const revealed = await revealBudgetTransactionRows(stored);
  const byId = new Map<string, InternalTransferLeg>();
  for (const row of revealed) {
    byId.set(
      row.id,
      toLeg({
        ...row,
        date: String(row.date),
        amount: Number(row.amount),
        payee: row.payee ?? "",
      }),
    );
  }
  for (const row of created) {
    byId.set(row.id, toLeg(row));
  }

  const createdIds = new Set(created.map((row) => row.id));
  const pairs = findUniqueInternalTransferPairs(
    [...byId.values()],
    input.listedAccounts,
  ).filter(
    (pair) => createdIds.has(pair.from.id) || createdIds.has(pair.to.id),
  );
  if (pairs.length === 0) {
    return { recategorizedIds: [], rollupKeys: [] };
  }

  const recategorizedIds: string[] = [];
  const rollupKeys: InternalTransferRollupKey[] = [];
  const seenKeys = new Set<string>();
  const pushKey = (row: InternalTransferLeg) => {
    const flow = row.flow === "income" ? "income" : "expense";
    const before = `${row.date}|${row.category}|${flow}`;
    if (!seenKeys.has(before)) {
      seenKeys.add(before);
      rollupKeys.push({ date: row.date, category: row.category, flow });
    }
    const after = `${row.date}|${BUDGET_ACCOUNT_TRANSFER_CATEGORY}|${flow}`;
    if (!seenKeys.has(after)) {
      seenKeys.add(after);
      rollupKeys.push({
        date: row.date,
        category: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
        flow,
      });
    }
  };

  for (const pair of pairs) {
    for (const leg of [pair.from, pair.to]) {
      if (!isSilentInternalTransferRewriteCategory(leg.category)) continue;
      pushKey(leg);
      recategorizedIds.push(leg.id);
    }
  }
  if (recategorizedIds.length === 0) {
    return { recategorizedIds: [], rollupKeys: [] };
  }

  await input.db
    .update(budgetTransactions)
    .set({
      category: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(budgetTransactions.userId, input.userId),
        inArray(budgetTransactions.id, recategorizedIds),
      ),
    );

  return { recategorizedIds, rollupKeys };
}

import "server-only";

import { and, eq, inArray } from "drizzle-orm";
import {
  applyBudgetRuleToPastTransactions,
  getBudgetRulesForDataUser,
} from "@/lib/captain/budget/budget-rules";
import {
  buildImmerSoOffer,
  type ImmerSoBooking,
  type ImmerSoPreview,
  immerSoWinnerMismatchIds,
} from "@/lib/captain/budget/budget-rules-immer-so-shared";
import { revealBudgetTransactionRows } from "@/lib/captain/crypto/household-envelope";
import { budgetTransactions } from "@/lib/db/domain-schema";
import {
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

const bookingSelect = {
  id: budgetTransactions.id,
  userId: budgetTransactions.userId,
  accountId: budgetTransactions.accountId,
  date: budgetTransactions.date,
  payee: budgetTransactions.payee,
  bankPayee: budgetTransactions.bankPayee,
  amount: budgetTransactions.amount,
  flow: budgetTransactions.flow,
  category: budgetTransactions.category,
  splitRole: budgetTransactions.splitRole,
} as const;

function toBooking(row: {
  id: string;
  date: string | Date;
  payee: string | null;
  bankPayee: string | null;
  amount: string | number | null;
  flow: string;
  category: string;
  splitRole: string | null;
}): ImmerSoBooking {
  return {
    id: row.id,
    date: String(row.date),
    payee: row.payee ?? "",
    bankPayee: row.bankPayee,
    amount: Math.abs(Number(row.amount) || 0),
    flow: row.flow === "income" ? "income" : "expense",
    category: row.category,
    splitRole:
      row.splitRole === "identity" || row.splitRole === "leg"
        ? row.splitRole
        : null,
  };
}

async function loadOwnerBookings(
  actorUserId: string,
  ownerId: string,
  personFilter: HouseholdPersonFilter,
): Promise<ImmerSoBooking[] | null> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (!scope.filterUserIds.includes(ownerId)) return null;
  const rows = await withHouseholdLedgerDb(scope, async (db) => {
    const selected = await db
      .select(bookingSelect)
      .from(budgetTransactions)
      .where(eq(budgetTransactions.userId, ownerId));
    return revealBudgetTransactionRows(selected);
  });
  return rows.map(toBooking);
}

export async function previewImmerSoOffer(
  actorUserId: string,
  transactionId: string,
  personFilter: HouseholdPersonFilter,
): Promise<ImmerSoPreview | null> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return null;
  const found = await withHouseholdLedgerDb(scope, async (db) => {
    const selected = await db
      .select(bookingSelect)
      .from(budgetTransactions)
      .where(
        and(
          eq(budgetTransactions.id, transactionId),
          inArray(budgetTransactions.userId, scope.filterUserIds),
        ),
      )
      .limit(1);
    const revealed = await revealBudgetTransactionRows(selected);
    return revealed[0] ?? null;
  });
  if (!found) return null;
  const ownerId = found.userId;
  const bookings = await loadOwnerBookings(actorUserId, ownerId, personFilter);
  if (!bookings) return null;
  const rules = await getBudgetRulesForDataUser(actorUserId, ownerId);
  const booking = bookings.find((row) => row.id === transactionId);
  if (!booking) return null;
  const offer = buildImmerSoOffer({
    booking,
    rules,
    bookings,
    suppressed: false,
    priorCount: 0,
  });
  if (!offer) return null;
  return {
    ownerId,
    needle: offer.needle,
    flow: offer.flow,
    category: offer.category,
    payeeLabel: offer.payeeLabel,
    evidenceCount: offer.evidenceCount,
    storageKey: offer.storageKey,
  };
}

export async function immerSoWinnerMismatchCount(
  actorUserId: string,
  ruleId: string,
  ownerId: string,
  apply: boolean,
  personFilter: HouseholdPersonFilter,
): Promise<{ count: number }> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (!scope.filterUserIds.includes(ownerId)) return { count: 0 };
  const rules = await getBudgetRulesForDataUser(actorUserId, ownerId);
  if (!rules.some((rule) => rule.id === ruleId)) return { count: 0 };
  const bookings = await loadOwnerBookings(actorUserId, ownerId, personFilter);
  if (!bookings) return { count: 0 };
  const ids = immerSoWinnerMismatchIds(ruleId, rules, bookings);
  if (!apply || ids.length === 0) return { count: ids.length };
  const result = await applyBudgetRuleToPastTransactions(
    actorUserId,
    ruleId,
    { transactionIds: ids },
    { kind: "person", userId: ownerId },
  );
  return { count: result.updated };
}

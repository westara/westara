import "server-only";

import {
  and,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  notInArray,
  or,
} from "drizzle-orm";

import { revealContractBookingPayees } from "@/lib/captain/contracts/contracts-bookings";
import {
  bookingPayeeCoreKeys,
  contractPayeeCoreKey,
} from "@/lib/captain/contracts/contracts-evidence-shared";
import { contractRhythmFlag } from "@/lib/captain/contracts/contracts-rhythm-shared";
import type { HouseholdContractRow } from "@/lib/captain/contracts/contracts-shared";
import { budgetTransactions, householdContracts } from "@/lib/db/domain-schema";
import type { CaptainDb } from "@/lib/db/with-user";

/**
 * Debits only get linked when payee and amount point to one contract. A
 * changing amount, or two contracts with one payee and price, stay unlinked,
 * and so would look like a missing debit. Fills `laterPayeeDebitIso` for the
 * rows that look that way; the others need no read.
 */
export async function withLaterPayeeDebits(
  db: CaptainDb,
  rows: HouseholdContractRow[],
  todayIso = new Date().toISOString().slice(0, 10),
): Promise<HouseholdContractRow[]> {
  const lastById = new Map(
    rows.flatMap((row) => {
      const flag = contractRhythmFlag(row, todayIso);
      return flag?.kind === "missing" ? [[row.id, flag.lastIso] as const] : [];
    }),
  );
  if (lastById.size === 0) return rows;
  const suspects = rows.filter((row) => lastById.has(row.id));
  const oldest = [...lastById.values()].sort()[0] ?? todayIso;
  const debits = await revealContractBookingPayees(
    await db
      .select({
        userId: budgetTransactions.userId,
        accountId: budgetTransactions.accountId,
        date: budgetTransactions.date,
        payee: budgetTransactions.payee,
        bankPayee: budgetTransactions.bankPayee,
      })
      .from(budgetTransactions)
      .leftJoin(
        householdContracts,
        eq(householdContracts.id, budgetTransactions.contractId),
      )
      .where(
        and(
          inArray(budgetTransactions.userId, [
            ...new Set(suspects.map((row) => row.userId)),
          ]),
          eq(budgetTransactions.flow, "expense"),
          gt(budgetTransactions.date, oldest),
          or(
            isNull(budgetTransactions.contractId),
            notInArray(householdContracts.status, [
              "active",
              "paused",
              "ended",
            ]),
          ),
        ),
      )
      .orderBy(desc(budgetTransactions.date)),
  );
  const keyed = debits.map((debit) => ({
    userId: debit.userId,
    day: String(debit.date).slice(0, 10),
    keys: bookingPayeeCoreKeys(debit.payee, debit.bankPayee),
  }));
  return rows.map((row) => {
    const last = lastById.get(row.id);
    if (!last) return row;
    const own = new Set([
      contractPayeeCoreKey(row.displayName),
      ...row.evidenceBookings.flatMap((item) =>
        bookingPayeeCoreKeys(item.payee),
      ),
    ]);
    const later = keyed.find(
      (debit) =>
        debit.userId === row.userId &&
        debit.day > last &&
        debit.day <= todayIso &&
        debit.keys.some((key) => own.has(key)),
    );
    return { ...row, laterPayeeDebitIso: later?.day ?? null };
  });
}

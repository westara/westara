import "server-only";

import {
  and,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lte,
  max,
  sql,
} from "drizzle-orm";
import { DomainError } from "@/lib/api/domain-error-shared";
import { isLoanEligibleOther } from "@/lib/captain/accounts/illiquid-shared";
import { isBudgetAccountTransferCategory } from "@/lib/captain/budget/budget-categories-shared";
import { budgetTxNum } from "@/lib/captain/budget/budget-transactions-map-shared";
import {
  assignUnlinkedBookingsToContracts,
  bookingMatchesPayeeCore,
  bookingPayeeCoreKeys,
  CONTRACT_EVIDENCE_RECONCILE_STATUSES,
  CONTRACT_EVIDENCE_RECONCILE_WINDOW_DAYS,
  type ContractEvidenceMatchTarget,
  contractAmountAfterEvidence,
  contractAmountsEqual,
  contractEvidenceFingerprint,
  contractPayeeCoreKey,
  type createContractEvidenceRunCache,
  pickLiveContractForBooking,
  type UnlinkedBookingForContract,
} from "@/lib/captain/contracts/contracts-evidence-shared";
import { linkDebitsByRhythm } from "@/lib/captain/contracts/contracts-link-rhythm-shared";
import { contractDisplayNameFromPayee } from "@/lib/captain/contracts/contracts-scan-shared";
import {
  type ContractEvidenceBooking,
  coerceStoredContractCadence,
  coerceStoredContractStatus,
  isContractKind,
  isContractPaymentAccountType,
  resolveContractAccountLinks,
  visibleContractName,
} from "@/lib/captain/contracts/contracts-shared";
import { revealBudgetTransactionRows } from "@/lib/captain/crypto/household-envelope";
import {
  accounts,
  bankAisConnections,
  budgetTransactions,
  householdContracts,
} from "@/lib/db/domain-schema";
import type { CaptainDb } from "@/lib/db/with-user";

function isoDaysAgo(days: number, from = new Date()): string {
  const start = new Date(from);
  start.setUTCDate(start.getUTCDate() - days);
  return start.toISOString().slice(0, 10);
}

export async function revealContractBookingPayees<
  T extends {
    accountId?: string | null;
    payee?: string | null;
    bankPayee?: string | null;
  },
>(rows: T[]): Promise<T[]> {
  if (rows.length === 0) return rows;
  return revealBudgetTransactionRows(rows);
}

export function headlineFromRevealedPayee(payee: string): string {
  return contractDisplayNameFromPayee(payee) || "Contract";
}

export async function listLiveContractMatchTargets(
  db: CaptainDb,
  writeUserId: string,
): Promise<ContractEvidenceMatchTarget[]> {
  const live = await db
    .select({
      id: householdContracts.id,
      displayName: householdContracts.displayName,
      lastAmount: householdContracts.lastAmount,
      category: householdContracts.category,
      kind: householdContracts.kind,
      status: householdContracts.status,
    })
    .from(householdContracts)
    .where(
      and(
        eq(householdContracts.userId, writeUserId),
        inArray(householdContracts.status, [
          ...CONTRACT_EVIDENCE_RECONCILE_STATUSES,
        ]),
      ),
    );
  if (live.length === 0) return [];
  const linkedCores = await linkedPayeeCoresByContractIds(
    db,
    live.map((row) => row.id),
  );
  return live.map((row) => ({
    id: row.id,
    status: coerceStoredContractStatus(row.status),
    displayName: visibleContractName(row.displayName, ""),
    lastAmount: budgetTxNum(row.lastAmount),
    kind: row.kind && isContractKind(row.kind) ? row.kind : null,
    category: row.category,
    linkedPayeeCores: linkedCores.get(row.id) ?? [],
  }));
}

async function listUnlinkedExpenseBookings(
  db: CaptainDb,
  writeUserId: string,
  excludeIds: readonly string[] = [],
): Promise<UnlinkedBookingForContract[]> {
  const exclude = new Set(excludeIds);
  const rows = await db
    .select({
      id: budgetTransactions.id,
      payee: budgetTransactions.payee,
      bankPayee: budgetTransactions.bankPayee,
      accountId: budgetTransactions.accountId,
      amount: budgetTransactions.amount,
      flow: budgetTransactions.flow,
      category: budgetTransactions.category,
      transferPairId: budgetTransactions.transferPairId,
    })
    .from(budgetTransactions)
    .where(
      and(
        eq(budgetTransactions.userId, writeUserId),
        isNull(budgetTransactions.contractId),
        eq(budgetTransactions.flow, "expense"),
        gte(
          budgetTransactions.date,
          isoDaysAgo(CONTRACT_EVIDENCE_RECONCILE_WINDOW_DAYS),
        ),
      ),
    );
  const revealed = await revealContractBookingPayees(rows);
  return revealed
    .filter((row) => !exclude.has(row.id))
    .map((row) => ({
      id: row.id,
      payee: row.payee ?? "",
      bankPayee: row.bankPayee,
      amount: budgetTxNum(row.amount) ?? 0,
      flow: row.flow === "income" ? "income" : "expense",
      category: row.category,
      transferPairId: row.transferPairId,
    }));
}

export async function matchingUnlinkedBookingIds(
  db: CaptainDb,
  writeUserId: string,
  payee: string,
  excludeIds: readonly string[] = [],
): Promise<string[]> {
  const needle = contractPayeeCoreKey(payee);
  if (needle.length < 2) return [];
  const [live, bookings] = await Promise.all([
    listLiveContractMatchTargets(db, writeUserId),
    listUnlinkedExpenseBookings(db, writeUserId, excludeIds),
  ]);
  const assigned = assignUnlinkedBookingsToContracts({
    contracts: live,
    bookings,
  });
  const fromLive = live
    .filter((row) => contractPayeeCoreKey(row.displayName) === needle)
    .flatMap((row) => assigned.get(row.id) ?? []);
  if (fromLive.length > 0) return [...new Set(fromLive)];
  return bookings
    .filter((row) => {
      if (row.flow !== "expense") return false;
      if (row.transferPairId) return false;
      if (isBudgetAccountTransferCategory(row.category ?? "")) return false;
      return bookingMatchesPayeeCore(row.payee, row.bankPayee, needle);
    })
    .map((row) => row.id)
    .slice(0, 200);
}

export async function matchingUnlinkedBookingIdsForContract(
  db: CaptainDb,
  writeUserId: string,
  contractId: string,
): Promise<string[]> {
  const [live, bookings] = await Promise.all([
    listLiveContractMatchTargets(db, writeUserId),
    listUnlinkedExpenseBookings(db, writeUserId),
  ]);
  const assigned = assignUnlinkedBookingsToContracts({
    contracts: live,
    bookings,
  });
  return assigned.get(contractId) ?? [];
}

export async function findLiveContractForRevealedBooking(
  db: CaptainDb,
  writeUserId: string,
  booking: UnlinkedBookingForContract,
): Promise<ContractEvidenceMatchTarget | null> {
  const live = await listLiveContractMatchTargets(db, writeUserId);
  return pickLiveContractForBooking(live, booking);
}

export async function evidenceBookingsByContractIds(
  db: CaptainDb,
  ids: string[],
): Promise<Map<string, ContractEvidenceBooking[]>> {
  const map = new Map<string, ContractEvidenceBooking[]>();
  if (ids.length === 0) return map;
  const rows = await db
    .select({
      id: budgetTransactions.id,
      date: budgetTransactions.date,
      payee: budgetTransactions.payee,
      bankPayee: budgetTransactions.bankPayee,
      amount: budgetTransactions.amount,
      flow: budgetTransactions.flow,
      accountId: budgetTransactions.accountId,
      contractId: budgetTransactions.contractId,
    })
    .from(budgetTransactions)
    .where(inArray(budgetTransactions.contractId, ids));
  const revealed = await revealContractBookingPayees(rows);
  for (const row of revealed) {
    if (!row.contractId) continue;
    const list = map.get(row.contractId) ?? [];
    list.push({
      id: row.id,
      date: String(row.date).slice(0, 10),
      payee: visibleContractName(row.payee, ""),
      amount: budgetTxNum(row.amount) ?? 0,
      flow: row.flow === "income" ? "income" : "expense",
    });
    map.set(row.contractId, list);
  }
  for (const list of map.values()) {
    list.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  }
  return map;
}

/**
 * How far the account that paid each contract's last debit is booked. A
 * debit is only missing when that account has newer bookings. A booking
 * dated ahead says nothing about the days before it. Bookings without an
 * account count together, per book.
 */
export async function accountBookedUntilByContractIds(
  db: CaptainDb,
  ids: string[],
  todayIso = isoDaysAgo(0),
): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const lastDebits = await db
    .selectDistinctOn([budgetTransactions.contractId], {
      contractId: budgetTransactions.contractId,
      userId: budgetTransactions.userId,
      accountId: budgetTransactions.accountId,
    })
    .from(budgetTransactions)
    .where(inArray(budgetTransactions.contractId, ids))
    .orderBy(budgetTransactions.contractId, desc(budgetTransactions.date));
  if (lastDebits.length === 0) return new Map();
  const accountRows = await db
    .select({
      userId: budgetTransactions.userId,
      accountId: budgetTransactions.accountId,
      until: max(budgetTransactions.date),
    })
    .from(budgetTransactions)
    .where(
      and(
        inArray(budgetTransactions.userId, [
          ...new Set(lastDebits.map((row) => row.userId)),
        ]),
        lte(budgetTransactions.date, todayIso),
      ),
    )
    .groupBy(budgetTransactions.userId, budgetTransactions.accountId);
  const key = (row: { userId: string; accountId: string | null }) =>
    `${row.userId}|${row.accountId ?? ""}`;
  const until = new Map(accountRows.map((row) => [key(row), row.until]));
  return new Map(
    lastDebits.flatMap((row) => {
      const date = until.get(key(row));
      return row.contractId && date
        ? [[row.contractId, String(date).slice(0, 10)] as const]
        : [];
    }),
  );
}

async function linkedPayeeCoresByContractIds(
  db: CaptainDb,
  ids: string[],
): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>();
  if (ids.length === 0) return map;
  const rows = await db
    .select({
      payee: budgetTransactions.payee,
      bankPayee: budgetTransactions.bankPayee,
      accountId: budgetTransactions.accountId,
      contractId: budgetTransactions.contractId,
    })
    .from(budgetTransactions)
    .where(inArray(budgetTransactions.contractId, ids));
  const revealed = await revealContractBookingPayees(rows);
  for (const row of revealed) {
    if (!row.contractId) continue;
    const list = map.get(row.contractId) ?? [];
    for (const key of bookingPayeeCoreKeys(row.payee, row.bankPayee)) {
      if (!list.includes(key)) list.push(key);
    }
    map.set(row.contractId, list);
  }
  return map;
}

/**
 * Attach later same-title Actuals to suggested / active / paused rows. What
 * payee and price cannot place, the rhythm may (`linkDebitsByRhythm`).
 * Fills an empty contract amount from evidence. Never replaces a set amount.
 */
export async function reconcileLiveContractEvidence(
  db: CaptainDb,
  writeUserId: string,
): Promise<{ attached: number }> {
  const live = await db
    .select({
      id: householdContracts.id,
      displayName: householdContracts.displayName,
      lastAmount: householdContracts.lastAmount,
      category: householdContracts.category,
      kind: householdContracts.kind,
      status: householdContracts.status,
      cadence: householdContracts.cadence,
    })
    .from(householdContracts)
    .where(
      and(
        eq(householdContracts.userId, writeUserId),
        inArray(householdContracts.status, [
          ...CONTRACT_EVIDENCE_RECONCILE_STATUSES,
        ]),
      ),
    );
  if (live.length === 0) return { attached: 0 };

  const liveIds = live.map((row) => row.id);
  const [linkedCores, unlinked] = await Promise.all([
    linkedPayeeCoresByContractIds(db, liveIds),
    db
      .select({
        id: budgetTransactions.id,
        date: budgetTransactions.date,
        payee: budgetTransactions.payee,
        bankPayee: budgetTransactions.bankPayee,
        accountId: budgetTransactions.accountId,
        amount: budgetTransactions.amount,
        flow: budgetTransactions.flow,
        category: budgetTransactions.category,
        transferPairId: budgetTransactions.transferPairId,
      })
      .from(budgetTransactions)
      .where(
        and(
          eq(budgetTransactions.userId, writeUserId),
          isNull(budgetTransactions.contractId),
          eq(budgetTransactions.flow, "expense"),
          gte(
            budgetTransactions.date,
            isoDaysAgo(CONTRACT_EVIDENCE_RECONCILE_WINDOW_DAYS),
          ),
        ),
      ),
  ]);
  const revealedUnlinked = await revealContractBookingPayees(unlinked);
  const contracts = live.map((row) => ({
    id: row.id,
    status: coerceStoredContractStatus(row.status),
    displayName: visibleContractName(row.displayName, ""),
    lastAmount: budgetTxNum(row.lastAmount),
    kind: row.kind && isContractKind(row.kind) ? row.kind : null,
    category: row.category,
    cadence: coerceStoredContractCadence(row.cadence),
    linkedPayeeCores: linkedCores.get(row.id) ?? [],
  }));
  const bookings = revealedUnlinked.map((row) => ({
    id: row.id,
    date: String(row.date).slice(0, 10),
    payee: row.payee ?? "",
    bankPayee: row.bankPayee,
    amount: budgetTxNum(row.amount) ?? 0,
    flow: row.flow === "income" ? ("income" as const) : ("expense" as const),
    category: row.category,
    transferPairId: row.transferPairId,
  }));

  let attached = 0;
  const now = new Date();
  const attach = async (links: ReadonlyMap<string, string[]>) => {
    for (const [contractId, ids] of links) {
      if (ids.length === 0) continue;
      await db
        .update(budgetTransactions)
        .set({ contractId, updatedAt: now })
        .where(
          and(
            eq(budgetTransactions.userId, writeUserId),
            isNull(budgetTransactions.contractId),
            inArray(budgetTransactions.id, ids),
          ),
        );
      attached += ids.length;
    }
  };
  const assigned = assignUnlinkedBookingsToContracts({ contracts, bookings });
  await attach(assigned);

  const evidence = await evidenceBookingsByContractIds(db, liveIds);
  const taken = new Set([...assigned.values()].flat());
  await attach(
    linkDebitsByRhythm({
      contracts: contracts.map((row) => ({
        ...row,
        linked: evidence.get(row.id) ?? [],
      })),
      bookings: bookings.filter((row) => !taken.has(row.id)),
    }),
  );
  for (const row of live) {
    const next = contractAmountAfterEvidence({
      stored: budgetTxNum(row.lastAmount),
      evidence: evidence.get(row.id) ?? [],
    });
    if (next == null) continue;
    if (contractAmountsEqual(next, budgetTxNum(row.lastAmount))) continue;
    await db
      .update(householdContracts)
      .set({ lastAmount: String(next), updatedAt: now })
      .where(
        and(
          eq(householdContracts.id, row.id),
          eq(householdContracts.userId, writeUserId),
        ),
      );
  }

  return { attached };
}

export async function reconcileContractEvidenceForUsers(
  db: CaptainDb,
  userIds: readonly string[],
): Promise<void> {
  const seen = new Set<string>();
  for (const userId of userIds) {
    if (!userId || seen.has(userId)) continue;
    seen.add(userId);
    await reconcileLiveContractEvidence(db, userId);
  }
}

export async function refreshContractLastSeenFromEvidence(
  db: CaptainDb,
  writeUserId: string,
  contractId: string,
): Promise<void> {
  const [existing] = await db
    .select({ lastAmount: householdContracts.lastAmount })
    .from(householdContracts)
    .where(
      and(
        eq(householdContracts.id, contractId),
        eq(householdContracts.userId, writeUserId),
      ),
    )
    .limit(1);
  if (!existing) return;
  const evidence = await evidenceBookingsByContractIds(db, [contractId]);
  const stored = budgetTxNum(existing.lastAmount);
  const next = contractAmountAfterEvidence({
    stored,
    evidence: evidence.get(contractId) ?? [],
  });
  if (next == null || contractAmountsEqual(next, stored)) return;
  await db
    .update(householdContracts)
    .set({ lastAmount: String(next), updatedAt: new Date() })
    .where(
      and(
        eq(householdContracts.id, contractId),
        eq(householdContracts.userId, writeUserId),
      ),
    );
}

async function accountTypeAndRemoteKind(
  db: CaptainDb,
  writeUserId: string,
  accountId: string,
): Promise<{ accountType: string; remoteKind: string | null } | null> {
  const [account] = await db
    .select({
      id: accounts.id,
      accountType: accounts.accountType,
    })
    .from(accounts)
    .where(and(eq(accounts.id, accountId), eq(accounts.userId, writeUserId)))
    .limit(1);
  if (!account) return null;
  const [remote] = await db
    .select({ remoteKind: bankAisConnections.remoteKind })
    .from(bankAisConnections)
    .where(eq(bankAisConnections.accountId, accountId))
    .limit(1);
  return {
    accountType: String(account.accountType),
    remoteKind: remote?.remoteKind ?? null,
  };
}

export async function assertCashPaymentAccount(
  db: CaptainDb,
  writeUserId: string,
  accountId: string | null | undefined,
): Promise<void> {
  if (!accountId) return;
  const found = await accountTypeAndRemoteKind(db, writeUserId, accountId);
  if (!found || !isContractPaymentAccountType(found.accountType)) {
    throw new DomainError("INVALID_PAYMENT_ACCOUNT", {
      httpStatus: 400,
      message: "Payment account must be a cash account.",
    });
  }
}

export async function assertContractLinkedLoanAccount(
  db: CaptainDb,
  writeUserId: string,
  accountId: string | null | undefined,
): Promise<void> {
  if (!accountId) return;
  const found = await accountTypeAndRemoteKind(db, writeUserId, accountId);
  if (
    !found ||
    !isLoanEligibleOther({
      accountType: found.accountType,
      remoteKind: found.remoteKind,
    })
  ) {
    throw new DomainError("LINKED_LOAN_INVALID", {
      httpStatus: 400,
      message: "Link a Loan account.",
    });
  }
}

/**
 * Cash stays on payment account. A loan-eligible `other` sent as payment
 * moves onto linked loan. Then both FKs are asserted.
 */
export async function resolveContractPaymentAndLoan(
  db: CaptainDb,
  writeUserId: string,
  paymentAccountId: string | null | undefined,
  linkedLoanAccountId: string | null | undefined,
): Promise<{
  paymentAccountId: string | null;
  linkedLoanAccountId: string | null;
}> {
  const payment = paymentAccountId?.trim() || null;
  const linked = linkedLoanAccountId?.trim() || null;
  const paymentMeta = payment
    ? await accountTypeAndRemoteKind(db, writeUserId, payment)
    : null;
  const resolved = resolveContractAccountLinks({
    paymentAccountId: payment,
    linkedLoanAccountId: linked,
    paymentAccountType: paymentMeta?.accountType,
    paymentRemoteKind: paymentMeta?.remoteKind,
  });
  await assertCashPaymentAccount(db, writeUserId, resolved.paymentAccountId);
  await assertContractLinkedLoanAccount(
    db,
    writeUserId,
    resolved.linkedLoanAccountId,
  );
  return resolved;
}

/**
 * One aggregate read per table: see `contractEvidenceFingerprint`. The sum of
 * change times (exact numeric) moves on any edit, even one older than the
 * newest row.
 */
export async function readContractEvidenceFingerprint(
  db: CaptainDb,
  writeUserId: string,
  now = new Date(),
): Promise<string> {
  const [[bookings], [contracts]] = await Promise.all([
    db
      .select({
        count: sql<number>`count(*)::int`,
        changedAt: sql<
          string | null
        >`sum(extract(epoch from ${budgetTransactions.updatedAt}))::text`,
      })
      .from(budgetTransactions)
      .where(eq(budgetTransactions.userId, writeUserId)),
    db
      .select({
        count: sql<number>`count(*)::int`,
        changedAt: sql<
          string | null
        >`sum(extract(epoch from ${householdContracts.updatedAt}))::text`,
      })
      .from(householdContracts)
      .where(eq(householdContracts.userId, writeUserId)),
  ]);
  return contractEvidenceFingerprint({
    day: isoDaysAgo(CONTRACT_EVIDENCE_RECONCILE_WINDOW_DAYS, now),
    bookingCount: bookings?.count ?? 0,
    bookingsChangedAt: bookings?.changedAt ?? null,
    contractCount: contracts?.count ?? 0,
    contractsChangedAt: contracts?.changedAt ?? null,
  });
}

/**
 * The attach, skipped when the book has not changed since the last finished
 * run. Returns the fingerprint to remember once the transaction commits, or
 * null when it skipped. It is the state the run found, not the one it left:
 * a booking committed while it ran is in a later read but was never
 * attached. Its own writes move the fingerprint, so the next call runs once
 * more and then settles.
 */
export async function reconcileLiveContractEvidenceIfChanged(
  db: CaptainDb,
  writeUserId: string,
  runs: ReturnType<typeof createContractEvidenceRunCache>,
): Promise<string | null> {
  const before = await readContractEvidenceFingerprint(db, writeUserId);
  if (runs.isCurrent(writeUserId, before)) return null;
  runs.forget(writeUserId);
  await reconcileLiveContractEvidence(db, writeUserId);
  return before;
}

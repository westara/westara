import "server-only";

import { and, eq, inArray, isNull, ne } from "drizzle-orm";

import { DomainError } from "@/lib/api/domain-error-shared";
import {
  evidenceBookingsByContractIds,
  resolveContractPaymentAndLoan,
} from "@/lib/captain/contracts/contracts-bookings";
import {
  bookingPayeeCoreKeys,
  contractAmountsEqual,
  contractBookingAmountGroups,
  pickSplitAmountReplay,
} from "@/lib/captain/contracts/contracts-evidence-shared";
import {
  assertContractsBookEnabled,
  assertContractsModule,
} from "@/lib/captain/contracts/contracts-gate";
import {
  contractNum,
  mapContractRows,
} from "@/lib/captain/contracts/contracts-map";
import { takeOverNewPrice } from "@/lib/captain/contracts/contracts-price-change";
import {
  buildContractRejectKey,
  isUtilityContractCategory,
} from "@/lib/captain/contracts/contracts-scan-shared";
import {
  type ContractCadence,
  type ContractCreateStatus,
  type ContractKind,
  type ContractSource,
  type ContractStatus,
  canTransitionContractStatus,
  contractSplitChildStatus,
  type HouseholdContractRow,
  isContractCadence,
  isContractCreateStatus,
  isContractKind,
  isContractSource,
  isContractStatus,
  resolveContractKind,
  visibleContractName,
} from "@/lib/captain/contracts/contracts-shared";
import {
  encryptHouseholdBookField,
  getBookHouseholdIdForUser,
} from "@/lib/captain/crypto/household-envelope";
import { withUserDb } from "@/lib/db";
import { budgetTransactions, householdContracts } from "@/lib/db/domain-schema";
import type { CaptainDb } from "@/lib/db/with-user";
import {
  assertLedgerWriteUserId,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export type ContractWriteInput = {
  displayName: string;
  category?: string | null;
  lastAmount?: number | null;
  currency?: string;
  cadence?: ContractCadence;
  source?: ContractSource;
  status?: ContractCreateStatus | "paused";
  kind?: ContractKind | null;
  startDate?: string | null;
  minimumTermUntil?: string | null;
  noticePeriodDays?: number | null;
  noticeBy?: string | null;
  nextRenewal?: string | null;
  customerNumber?: string | null;
  paymentAccountId?: string | null;
  linkedLoanAccountId?: string | null;
  notes?: string | null;
  monthlyEquivalent?: number | null;
  evidenceTransactionIds?: string[];
  rejectKey?: string | null;
  confidence?: number | null;
};

async function sealCustomerNumber(
  writeUserId: string,
  value: string | null | undefined,
): Promise<string | null> {
  const trimmed = value?.trim() || null;
  if (!trimmed) return null;
  const householdId = await getBookHouseholdIdForUser(writeUserId);
  if (!householdId) return trimmed;
  return encryptHouseholdBookField(householdId, trimmed);
}

async function mappedContract(
  db: CaptainDb,
  row: typeof householdContracts.$inferSelect,
): Promise<HouseholdContractRow> {
  const evidence = await evidenceBookingsByContractIds(db, [row.id]);
  const [mapped] = await mapContractRows([row], evidence);
  if (!mapped) {
    throw new DomainError("NOT_FOUND", { httpStatus: 404 });
  }
  return mapped;
}

/**
 * Insert + link evidence on an existing tenant connection.
 * Callers already inside `withHouseholdLedgerWrite` must use this — do not nest
 * `createHouseholdContract`.
 */
export async function persistHouseholdContract(
  db: CaptainDb,
  writeUserId: string,
  input: ContractWriteInput,
): Promise<HouseholdContractRow> {
  const displayName = visibleContractName(input.displayName, "").trim();
  if (!displayName) {
    throw new DomainError("CONTRACT_NAME_REQUIRED", { httpStatus: 400 });
  }
  const status = input.status ?? "active";
  if (status !== "paused" && !isContractCreateStatus(status)) {
    throw new DomainError("INVALID_STATUS", { httpStatus: 409 });
  }
  const cadence = input.cadence ?? "monthly";
  const source = input.source ?? "user";
  const customerNumber = await sealCustomerNumber(
    writeUserId,
    input.customerNumber,
  );
  const notes = await sealCustomerNumber(writeUserId, input.notes);
  const accountLinks = await resolveContractPaymentAndLoan(
    db,
    writeUserId,
    input.paymentAccountId,
    input.linkedLoanAccountId,
  );
  const [inserted] = await db
    .insert(householdContracts)
    .values({
      userId: writeUserId,
      displayName,
      category: input.category?.trim() || null,
      lastAmount: input.lastAmount != null ? String(input.lastAmount) : null,
      currency: (input.currency ?? "EUR").slice(0, 3).toUpperCase(),
      cadence,
      source,
      status,
      kind: resolveContractKind(input.category, input.kind),
      startDate: input.startDate ?? null,
      minimumTermUntil: input.minimumTermUntil ?? null,
      noticePeriodDays: input.noticePeriodDays ?? null,
      noticeBy: input.noticeBy ?? null,
      nextRenewal: input.nextRenewal ?? null,
      customerNumber,
      paymentAccountId: accountLinks.paymentAccountId,
      linkedLoanAccountId: accountLinks.linkedLoanAccountId,
      notes,
      monthlyEquivalent:
        input.monthlyEquivalent != null
          ? String(input.monthlyEquivalent)
          : null,
      rejectKey: input.rejectKey ?? null,
      confidence: input.confidence != null ? String(input.confidence) : null,
      updatedAt: new Date(),
    })
    .returning();
  if (!inserted) {
    throw new DomainError("CONTRACT_CREATE_FAILED", { httpStatus: 500 });
  }
  const evidenceIds = input.evidenceTransactionIds ?? [];
  if (evidenceIds.length > 0) {
    await db
      .update(budgetTransactions)
      .set({ contractId: inserted.id, updatedAt: new Date() })
      .where(
        and(
          eq(budgetTransactions.userId, writeUserId),
          isNull(budgetTransactions.contractId),
          inArray(budgetTransactions.id, evidenceIds),
        ),
      );
  }
  return mappedContract(db, inserted);
}

export async function createHouseholdContract(
  actorUserId: string,
  input: ContractWriteInput,
  personFilter: HouseholdPersonFilter = { kind: "me" },
): Promise<HouseholdContractRow> {
  await assertContractsModule(actorUserId);
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const writeUserId = assertLedgerWriteUserId(scope);
  await assertContractsBookEnabled(writeUserId);
  return withHouseholdLedgerWrite(scope, async (db) =>
    persistHouseholdContract(db, writeUserId, {
      ...input,
      source: "user",
      status: "active",
    }),
  );
}

export async function patchHouseholdContract(
  actorUserId: string,
  contractId: string,
  input: Omit<Partial<ContractWriteInput>, "status"> & {
    status?: ContractStatus;
  },
  personFilter: HouseholdPersonFilter = { kind: "me" },
): Promise<HouseholdContractRow> {
  await assertContractsModule(actorUserId);
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const writeUserId = assertLedgerWriteUserId(scope);
  await assertContractsBookEnabled(writeUserId);

  return withHouseholdLedgerWrite(scope, async (db) => {
    const [existing] = await db
      .select()
      .from(householdContracts)
      .where(
        and(
          eq(householdContracts.id, contractId),
          eq(householdContracts.userId, writeUserId),
        ),
      )
      .limit(1);
    if (!existing) {
      throw new DomainError("NOT_FOUND", { httpStatus: 404 });
    }
    const from = isContractStatus(existing.status) ? existing.status : "ended";
    if (input.status && input.status !== from) {
      if (!canTransitionContractStatus(from, input.status, "captain")) {
        throw new DomainError("INVALID_STATUS", { httpStatus: 409 });
      }
    }
    const customerNumber =
      input.customerNumber === undefined
        ? undefined
        : await sealCustomerNumber(writeUserId, input.customerNumber);
    const notes =
      input.notes === undefined
        ? undefined
        : await sealCustomerNumber(writeUserId, input.notes);
    const nextPayment =
      input.paymentAccountId !== undefined
        ? input.paymentAccountId
        : existing.paymentAccountId;
    const nextLinkedLoan =
      input.linkedLoanAccountId !== undefined
        ? input.linkedLoanAccountId
        : existing.linkedLoanAccountId;
    const resolvedAccounts =
      input.paymentAccountId !== undefined ||
      input.linkedLoanAccountId !== undefined
        ? await resolveContractPaymentAndLoan(
            db,
            writeUserId,
            nextPayment,
            nextLinkedLoan,
          )
        : null;
    const nextName =
      input.displayName != null
        ? visibleContractName(input.displayName, "").trim()
        : undefined;
    if (input.displayName != null && !nextName) {
      throw new DomainError("CONTRACT_NAME_REQUIRED", { httpStatus: 400 });
    }

    const nextCategory =
      input.category !== undefined
        ? input.category?.trim() || null
        : existing.category;
    const chosenKind =
      input.kind !== undefined
        ? input.kind
        : existing.kind && isContractKind(existing.kind)
          ? existing.kind
          : null;
    const kindChanging =
      input.category !== undefined || input.kind !== undefined;
    if (
      input.lastAmount != null &&
      from === "active" &&
      !contractAmountsEqual(input.lastAmount, contractNum(existing.lastAmount))
    ) {
      await takeOverNewPrice(db, writeUserId, contractId, input.lastAmount);
    }

    const [updated] = await db
      .update(householdContracts)
      .set({
        ...(nextName != null ? { displayName: nextName } : {}),
        ...(input.category !== undefined ? { category: nextCategory } : {}),
        ...(input.lastAmount !== undefined
          ? {
              lastAmount:
                input.lastAmount != null ? String(input.lastAmount) : null,
            }
          : {}),
        ...(input.currency
          ? { currency: input.currency.slice(0, 3).toUpperCase() }
          : {}),
        ...(input.cadence ? { cadence: input.cadence } : {}),
        ...(input.status ? { status: input.status } : {}),
        ...(kindChanging
          ? { kind: resolveContractKind(nextCategory, chosenKind) }
          : {}),
        ...(input.startDate !== undefined
          ? { startDate: input.startDate }
          : {}),
        ...(input.minimumTermUntil !== undefined
          ? { minimumTermUntil: input.minimumTermUntil }
          : {}),
        ...(input.noticePeriodDays !== undefined
          ? { noticePeriodDays: input.noticePeriodDays }
          : {}),
        ...(input.noticeBy !== undefined ? { noticeBy: input.noticeBy } : {}),
        ...(input.nextRenewal !== undefined
          ? { nextRenewal: input.nextRenewal }
          : {}),
        ...(customerNumber !== undefined ? { customerNumber } : {}),
        ...(resolvedAccounts
          ? {
              paymentAccountId: resolvedAccounts.paymentAccountId,
              linkedLoanAccountId: resolvedAccounts.linkedLoanAccountId,
            }
          : {}),
        ...(notes !== undefined ? { notes } : {}),
        ...(input.monthlyEquivalent !== undefined
          ? {
              monthlyEquivalent:
                input.monthlyEquivalent != null
                  ? String(input.monthlyEquivalent)
                  : null,
            }
          : {}),
        ...(input.rejectKey !== undefined
          ? { rejectKey: input.rejectKey }
          : {}),
        ...(input.noticeBy !== undefined ? { noticeReminderSentAt: null } : {}),
        updatedAt: new Date(),
      })
      .where(eq(householdContracts.id, contractId))
      .returning();
    if (!updated) {
      throw new DomainError("NOT_FOUND", { httpStatus: 404 });
    }
    return mappedContract(db, updated);
  });
}

/**
 * Confirm the suggestions the captain saw, all or none (C2: only these ids,
 * never "every suggestion"). One already active counts as confirmed, so a
 * retry after a lost answer succeeds; any other status refuses the whole set.
 */
export async function confirmSuggestedContracts(
  actorUserId: string,
  contractIds: readonly string[],
  personFilter: HouseholdPersonFilter = { kind: "me" },
): Promise<{ confirmed: number }> {
  await assertContractsModule(actorUserId);
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const writeUserId = assertLedgerWriteUserId(scope);
  await assertContractsBookEnabled(writeUserId);
  const ids = [...new Set(contractIds)];
  return withHouseholdLedgerWrite(scope, async (db) => {
    const mine = and(
      eq(householdContracts.userId, writeUserId),
      inArray(householdContracts.id, ids),
    );
    const rows = await db
      .select({ id: householdContracts.id, status: householdContracts.status })
      .from(householdContracts)
      .where(mine)
      .orderBy(householdContracts.id)
      .for("update");
    if (rows.length !== ids.length) {
      throw new DomainError("NOT_FOUND", { httpStatus: 404 });
    }
    for (const row of rows) {
      const from = isContractStatus(row.status) ? row.status : "ended";
      if (from === "active") continue;
      if (!canTransitionContractStatus(from, "active", "confirm")) {
        throw new DomainError("INVALID_STATUS", { httpStatus: 409 });
      }
    }
    await db
      .update(householdContracts)
      .set({ status: "active", updatedAt: new Date() })
      .where(and(mine, eq(householdContracts.status, "suggested")));
    return { confirmed: ids.length };
  });
}

export async function rejectHouseholdContract(
  actorUserId: string,
  contractId: string,
  personFilter: HouseholdPersonFilter = { kind: "me" },
): Promise<HouseholdContractRow> {
  await assertContractsModule(actorUserId);
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const writeUserId = assertLedgerWriteUserId(scope);
  await assertContractsBookEnabled(writeUserId);
  return withHouseholdLedgerWrite(scope, async (db) => {
    const [existing] = await db
      .select()
      .from(householdContracts)
      .where(
        and(
          eq(householdContracts.id, contractId),
          eq(householdContracts.userId, writeUserId),
        ),
      )
      .limit(1);
    if (!existing) throw new DomainError("NOT_FOUND", { httpStatus: 404 });
    const from = isContractStatus(existing.status) ? existing.status : "ended";
    if (!canTransitionContractStatus(from, "rejected", "reject")) {
      throw new DomainError("INVALID_STATUS", { httpStatus: 409 });
    }
    const cadence = isContractCadence(existing.cadence)
      ? existing.cadence
      : "irregular";
    const kind =
      existing.kind && isContractKind(existing.kind) ? existing.kind : null;
    const rejectKey =
      existing.rejectKey ||
      buildContractRejectKey({
        payee: existing.displayName,
        cadence,
        medianAmount: Math.abs(contractNum(existing.lastAmount) ?? 0),
        utility: isUtilityContractCategory(existing.category, kind),
      });
    const [updated] = await db
      .update(householdContracts)
      .set({
        status: "rejected",
        rejectKey,
        updatedAt: new Date(),
      })
      .where(eq(householdContracts.id, contractId))
      .returning();
    if (!updated) throw new DomainError("NOT_FOUND", { httpStatus: 404 });
    return mappedContract(db, updated);
  });
}

export async function deleteHouseholdContract(
  actorUserId: string,
  contractId: string,
  personFilter: HouseholdPersonFilter = { kind: "me" },
): Promise<void> {
  await assertContractsModule(actorUserId);
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const writeUserId = assertLedgerWriteUserId(scope);
  await assertContractsBookEnabled(writeUserId);
  await withHouseholdLedgerWrite(scope, async (db) => {
    const deleted = await db
      .delete(householdContracts)
      .where(
        and(
          eq(householdContracts.id, contractId),
          eq(householdContracts.userId, writeUserId),
        ),
      )
      .returning({ id: householdContracts.id });
    if (deleted.length === 0) {
      throw new DomainError("NOT_FOUND", { httpStatus: 404 });
    }
  });
}

export async function splitHouseholdContract(
  actorUserId: string,
  contractId: string,
  personFilter: HouseholdPersonFilter = { kind: "me" },
): Promise<HouseholdContractRow> {
  await assertContractsModule(actorUserId);
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const writeUserId = assertLedgerWriteUserId(scope);
  await assertContractsBookEnabled(writeUserId);
  return withHouseholdLedgerWrite(scope, async (db) => {
    const [existing] = await db
      .select()
      .from(householdContracts)
      .where(
        and(
          eq(householdContracts.id, contractId),
          eq(householdContracts.userId, writeUserId),
        ),
      )
      .limit(1);
    if (!existing) throw new DomainError("NOT_FOUND", { httpStatus: 404 });
    const from = isContractStatus(existing.status) ? existing.status : "ended";
    if (from !== "suggested") {
      throw new DomainError("INVALID_STATUS", { httpStatus: 409 });
    }
    const cadence = isContractCadence(existing.cadence)
      ? existing.cadence
      : "monthly";
    const source = isContractSource(existing.source)
      ? existing.source
      : "pattern";
    const kind =
      existing.kind && isContractKind(existing.kind) ? existing.kind : null;
    const cloneName = existing.displayName.trim().endsWith("· 2")
      ? existing.displayName
      : `${existing.displayName.trim()} · 2`;
    return persistHouseholdContract(db, writeUserId, {
      displayName: cloneName,
      category: existing.category,
      lastAmount: contractNum(existing.lastAmount),
      currency: existing.currency,
      cadence,
      source,
      status: "suggested",
      kind,
    });
  });
}

/**
 * Move one outside amount group onto a new contract.
 * The source amount stays. Bookings carry the merchant match.
 */
export async function splitContractAmountGroup(
  actorUserId: string,
  contractId: string,
  input: {
    amount: number;
    displayName: string;
    contractAmount?: number | null;
  },
  personFilter: HouseholdPersonFilter = { kind: "me" },
): Promise<{ row: HouseholdContractRow; created: boolean }> {
  await assertContractsModule(actorUserId);
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const writeUserId = assertLedgerWriteUserId(scope);
  await assertContractsBookEnabled(writeUserId);
  return withHouseholdLedgerWrite(scope, async (db) => {
    const [existing] = await db
      .select()
      .from(householdContracts)
      .where(
        and(
          eq(householdContracts.id, contractId),
          eq(householdContracts.userId, writeUserId),
        ),
      )
      .limit(1);
    if (!existing) throw new DomainError("NOT_FOUND", { httpStatus: 404 });
    const from = isContractStatus(existing.status) ? existing.status : "ended";
    const childStatus = contractSplitChildStatus(from);
    if (!childStatus) {
      throw new DomainError("INVALID_STATUS", { httpStatus: 409 });
    }
    const displayName = visibleContractName(input.displayName, "").trim();
    if (!displayName) {
      throw new DomainError("CONTRACT_NAME_REQUIRED", { httpStatus: 400 });
    }
    const stored = contractNum(existing.lastAmount);
    let amountForGroups = stored;
    if (
      input.contractAmount != null &&
      Number.isFinite(input.contractAmount) &&
      input.contractAmount >= 0
    ) {
      const cents = Math.round(input.contractAmount * 100);
      if (stored == null || Math.round(Math.abs(stored) * 100) !== cents) {
        amountForGroups = cents / 100;
      }
    }
    const evidence = await evidenceBookingsByContractIds(db, [existing.id]);
    const parentBookings = evidence.get(existing.id) ?? [];
    const requestedCents = Math.round(Math.abs(input.amount) * 100);
    const group = contractBookingAmountGroups({
      bookings: parentBookings,
      contractAmount: amountForGroups,
      category: existing.category,
      kind:
        existing.kind && isContractKind(existing.kind) ? existing.kind : null,
    }).find(
      (item) =>
        item.outside && Math.round(item.amount * 100) === requestedCents,
    );
    const cadence = isContractCadence(existing.cadence)
      ? existing.cadence
      : "monthly";
    const category = existing.category?.trim() || null;
    const currency = (existing.currency ?? "EUR").slice(0, 3).toUpperCase();
    if (!group || group.bookingIds.length === 0) {
      const parentPayeeKeys = new Set<string>();
      for (const key of bookingPayeeCoreKeys(existing.displayName, null)) {
        parentPayeeKeys.add(key);
      }
      for (const booking of parentBookings) {
        for (const key of bookingPayeeCoreKeys(booking.payee, null)) {
          parentPayeeKeys.add(key);
        }
      }
      const siblings = await db
        .select()
        .from(householdContracts)
        .where(
          and(
            eq(householdContracts.userId, writeUserId),
            ne(householdContracts.id, existing.id),
          ),
        );
      const amountSiblings = siblings.filter((row) => {
        const amount = contractNum(row.lastAmount);
        return (
          amount != null &&
          Math.round(Math.abs(amount) * 100) === requestedCents
        );
      });
      const siblingEvidence = await evidenceBookingsByContractIds(
        db,
        amountSiblings.map((row) => row.id),
      );
      const parentCreatedAt =
        existing.createdAt instanceof Date
          ? existing.createdAt.toISOString()
          : String(existing.createdAt ?? "");
      const replay = pickSplitAmountReplay({
        amountCents: requestedCents,
        displayName,
        parentCreatedAt,
        parentCategory: category,
        parentCurrency: currency,
        parentCadence: cadence,
        parentPayeeKeys: [...parentPayeeKeys],
        candidates: amountSiblings.map((row) => {
          const bookings = siblingEvidence.get(row.id) ?? [];
          const payeeKeys = new Set<string>();
          for (const booking of bookings) {
            for (const key of bookingPayeeCoreKeys(booking.payee, null)) {
              payeeKeys.add(key);
            }
          }
          const createdAt =
            row.createdAt instanceof Date
              ? row.createdAt.toISOString()
              : String(row.createdAt);
          return {
            id: row.id,
            displayName: row.displayName,
            lastAmountCents: requestedCents,
            category: row.category?.trim() || null,
            currency: (row.currency ?? "").slice(0, 3).toUpperCase(),
            cadence: row.cadence,
            createdAt,
            bookingCents: bookings.map((booking) =>
              Math.round(Math.abs(booking.amount) * 100),
            ),
            payeeKeys: [...payeeKeys],
          };
        }),
      });
      const replayRow = replay
        ? amountSiblings.find((row) => row.id === replay.id)
        : undefined;
      if (replayRow) {
        return {
          row: await mappedContract(db, replayRow),
          created: false,
        };
      }
      throw new DomainError("CONTRACT_AMOUNT_STAYS", { httpStatus: 400 });
    }
    if (
      amountForGroups != null &&
      (stored == null ||
        Math.round(Math.abs(stored) * 100) !==
          Math.round(Math.abs(amountForGroups) * 100))
    ) {
      await db
        .update(householdContracts)
        .set({
          lastAmount: amountForGroups.toFixed(2),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(householdContracts.id, existing.id),
            eq(householdContracts.userId, writeUserId),
          ),
        );
    }
    const created = await persistHouseholdContract(db, writeUserId, {
      displayName,
      category: existing.category,
      lastAmount: group.amount,
      currency: existing.currency,
      cadence,
      source: "user",
      status: childStatus,
      kind:
        existing.kind && isContractKind(existing.kind) ? existing.kind : null,
      paymentAccountId: existing.paymentAccountId,
    });
    const moved = await db
      .update(budgetTransactions)
      .set({ contractId: created.id, updatedAt: new Date() })
      .where(
        and(
          eq(budgetTransactions.userId, writeUserId),
          eq(budgetTransactions.contractId, existing.id),
          inArray(budgetTransactions.id, group.bookingIds),
        ),
      )
      .returning({ id: budgetTransactions.id });
    if (moved.length !== group.bookingIds.length) {
      if (moved.length > 0) {
        await db
          .update(budgetTransactions)
          .set({ contractId: existing.id, updatedAt: new Date() })
          .where(
            and(
              eq(budgetTransactions.userId, writeUserId),
              inArray(
                budgetTransactions.id,
                moved.map((row) => row.id),
              ),
            ),
          );
      }
      await db
        .delete(householdContracts)
        .where(eq(householdContracts.id, created.id));
      throw new DomainError("CONTRACT_BOOKINGS_UNMOVED", { httpStatus: 409 });
    }
    const [fresh] = await db
      .select()
      .from(householdContracts)
      .where(
        and(
          eq(householdContracts.id, created.id),
          eq(householdContracts.userId, writeUserId),
        ),
      )
      .limit(1);
    if (!fresh) throw new DomainError("NOT_FOUND", { httpStatus: 404 });
    return { row: await mappedContract(db, fresh), created: true };
  });
}

export async function detachContractsCategory(
  db: CaptainDb,
  dataUserId: string,
  label: string,
): Promise<void> {
  await db
    .update(householdContracts)
    .set({ category: null, updatedAt: new Date() })
    .where(
      and(
        eq(householdContracts.userId, dataUserId),
        eq(householdContracts.category, label),
      ),
    );
}

export async function renameContractsCategory(
  db: CaptainDb,
  dataUserId: string,
  fromLabel: string,
  toLabel: string,
): Promise<void> {
  if (fromLabel === toLabel) return;
  await db
    .update(householdContracts)
    .set({ category: toLabel, updatedAt: new Date() })
    .where(
      and(
        eq(householdContracts.userId, dataUserId),
        eq(householdContracts.category, fromLabel),
      ),
    );
}

export async function markNoticeEmailsSent(
  userId: string,
  contractIds: readonly string[],
): Promise<void> {
  if (contractIds.length === 0) return;
  await withUserDb(userId, async (db) => {
    await db
      .update(householdContracts)
      .set({ noticeReminderSentAt: new Date(), updatedAt: new Date() })
      .where(
        and(
          eq(householdContracts.userId, userId),
          inArray(householdContracts.id, [...contractIds]),
        ),
      );
  });
}

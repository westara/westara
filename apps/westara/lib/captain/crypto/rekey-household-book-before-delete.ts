import "server-only";

import { randomUUID } from "node:crypto";

import { and, eq, inArray, isNull, ne } from "drizzle-orm";

import {
  configuredBookKeks,
  isBookFieldCiphertext,
  mintBookDek,
  rekeyBookField,
  resolveBookSecretsKey,
  unwrapBookDekWithConfiguredKeys,
  wrapBookDek,
} from "@/lib/crypto/book-envelope-core";
import type { CaptainDb } from "@/lib/db";
import {
  accountStatements,
  accounts,
  bankAisConnections,
  budgetEntries,
  budgetReceiptLines,
  budgetTransactions,
  householdContracts,
  householdMembers,
  households,
} from "@/lib/db/domain-schema";
import { ensureHouseholdBillingRow } from "@/lib/entitlements/household";
import { logger } from "@/lib/logger";

const SUCCESSOR_HOUSEHOLD_NAME = "Personal Household";

/**
 * Sealed book fields are bound to the household that wraps the DEK.
 * Deleting that row without a move makes IBAN, notes, and payee unreadable.
 */
export class HouseholdBookRekeyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HouseholdBookRekeyError";
  }
}

type Destination = {
  householdId: string;
  dek: Buffer;
};

type FieldMove = {
  value: string | null;
  changed: boolean;
};

function hasCiphertext(value: string | null | undefined): boolean {
  return isBookFieldCiphertext(value?.trim() || null);
}

function moveField(
  stored: string | null | undefined,
  fromDek: Buffer | null,
  fromHouseholdId: string,
  destination: Destination | null,
  strict: boolean,
): FieldMove {
  const value = stored ?? null;
  if (!hasCiphertext(value)) return { value, changed: false };
  if (!fromDek || !destination) {
    if (strict) {
      throw new HouseholdBookRekeyError(
        "Cannot delete household until sealed book fields rekey. The book key is unavailable.",
      );
    }
    return { value, changed: false };
  }
  try {
    const next = rekeyBookField(
      value,
      fromDek,
      fromHouseholdId,
      destination.dek,
      destination.householdId,
    );
    return { value: next, changed: next !== value };
  } catch {
    if (strict) {
      throw new HouseholdBookRekeyError(
        "Cannot delete household until sealed book fields rekey. A field did not decrypt.",
      );
    }
    return { value, changed: false };
  }
}

async function loadDyingDek(
  tx: CaptainDb,
  householdId: string,
): Promise<Buffer | null> {
  const [row] = await tx
    .select({ wrapped: households.bookDekWrapped })
    .from(households)
    .where(eq(households.id, householdId))
    .limit(1);
  if (!row?.wrapped) return null;
  if (configuredBookKeks().length === 0) {
    throw new HouseholdBookRekeyError(
      "Cannot delete household until sealed book fields rekey. The book key is unavailable.",
    );
  }
  try {
    return unwrapBookDekWithConfiguredKeys(row.wrapped, householdId);
  } catch {
    throw new HouseholdBookRekeyError(
      "Cannot delete household until sealed book fields rekey. The household book key did not unwrap.",
    );
  }
}

async function destinationForUser(
  tx: CaptainDb,
  userId: string,
  dyingHouseholdId: string,
  cache: Map<string, Destination>,
): Promise<Destination> {
  const cached = cache.get(userId);
  if (cached) return cached;

  const kek = resolveBookSecretsKey();
  if (!kek) {
    throw new HouseholdBookRekeyError(
      "Cannot delete household until sealed book fields rekey. The book key is unavailable.",
    );
  }

  const [owned] = await tx
    .select({
      id: households.id,
      wrapped: households.bookDekWrapped,
    })
    .from(households)
    .where(
      and(eq(households.ownerId, userId), ne(households.id, dyingHouseholdId)),
    )
    .limit(1);

  if (owned?.wrapped) {
    let dek: Buffer;
    try {
      dek = unwrapBookDekWithConfiguredKeys(owned.wrapped, owned.id);
    } catch {
      throw new HouseholdBookRekeyError(
        "Cannot delete household until sealed book fields rekey. The destination book key did not unwrap.",
      );
    }
    const destination = { householdId: owned.id, dek };
    cache.set(userId, destination);
    return destination;
  }

  if (owned && !owned.wrapped) {
    const dek = mintBookDek();
    const wrapped = wrapBookDek(dek, kek, owned.id);
    const updated = await tx
      .update(households)
      .set({ bookDekWrapped: wrapped })
      .where(
        and(eq(households.id, owned.id), isNull(households.bookDekWrapped)),
      )
      .returning({ id: households.id });
    if (updated[0]) {
      const destination = { householdId: owned.id, dek };
      cache.set(userId, destination);
      return destination;
    }
    const [again] = await tx
      .select({ wrapped: households.bookDekWrapped })
      .from(households)
      .where(eq(households.id, owned.id))
      .limit(1);
    if (!again?.wrapped) {
      throw new HouseholdBookRekeyError(
        "Cannot delete household until sealed book fields rekey. The destination book key did not unwrap.",
      );
    }
    const dekAgain = unwrapBookDekWithConfiguredKeys(again.wrapped, owned.id);
    const destination = { householdId: owned.id, dek: dekAgain };
    cache.set(userId, destination);
    return destination;
  }

  const householdId = randomUUID();
  const dek = mintBookDek();
  const wrapped = wrapBookDek(dek, kek, householdId);
  await tx.insert(households).values({
    id: householdId,
    name: SUCCESSOR_HOUSEHOLD_NAME,
    ownerId: userId,
    bookDekWrapped: wrapped,
  });
  await tx.insert(householdMembers).values({
    householdId,
    userId,
    role: "owner",
  });
  await ensureHouseholdBillingRow(tx, householdId);
  const destination = { householdId, dek };
  cache.set(userId, destination);
  return destination;
}

/**
 * Re-encrypt book fields onto each surviving person's household, then
 * repoint their accounts. The caller deletes the household row after this
 * returns, in the same transaction.
 *
 * `departingUserId` is the captain whose rows are about to be deleted with
 * the user. Their ciphertext is left in place. Everyone else gets a shell.
 */
export async function rekeyHouseholdBookBeforeDelete(
  tx: CaptainDb,
  input: {
    householdId: string;
    departingUserId?: string | null;
  },
): Promise<void> {
  const householdId = input.householdId;
  const departingUserId = input.departingUserId ?? null;
  const fromDek = await loadDyingDek(tx, householdId);
  const kekPresent = resolveBookSecretsKey() !== null;
  const cache = new Map<string, Destination>();

  const memberRows = await tx
    .select({ userId: householdMembers.userId })
    .from(householdMembers)
    .where(eq(householdMembers.householdId, householdId));
  const survivingUserIds = new Set(
    memberRows
      .map((row) => row.userId)
      .filter((userId) => userId !== departingUserId),
  );

  const accountRows = await tx
    .select({
      id: accounts.id,
      userId: accounts.userId,
      iban: accounts.iban,
      notes: accounts.notes,
    })
    .from(accounts)
    .where(eq(accounts.householdId, householdId));

  for (const row of accountRows) {
    if (row.userId !== departingUserId) survivingUserIds.add(row.userId);
  }

  const accountIds = accountRows.map((row) => row.id);
  const statementRows =
    accountIds.length === 0
      ? []
      : await tx
          .select({
            id: accountStatements.id,
            iban: accountStatements.iban,
            userId: accounts.userId,
          })
          .from(accountStatements)
          .innerJoin(accounts, eq(accounts.id, accountStatements.accountId))
          .where(inArray(accountStatements.accountId, accountIds));

  const budgetRows =
    accountIds.length === 0
      ? []
      : await tx
          .select({
            id: budgetTransactions.id,
            userId: budgetTransactions.userId,
            payee: budgetTransactions.payee,
            bankPayee: budgetTransactions.bankPayee,
            notes: budgetTransactions.notes,
          })
          .from(budgetTransactions)
          .where(inArray(budgetTransactions.accountId, accountIds));

  const survivingList = [...survivingUserIds];
  const holderRows =
    survivingList.length === 0
      ? []
      : await tx
          .select({
            id: bankAisConnections.id,
            userId: bankAisConnections.userId,
            remoteHolderName: bankAisConnections.remoteHolderName,
          })
          .from(bankAisConnections)
          .where(inArray(bankAisConnections.userId, survivingList));

  const contractRows =
    survivingList.length === 0
      ? []
      : await tx
          .select({
            id: householdContracts.id,
            userId: householdContracts.userId,
            customerNumber: householdContracts.customerNumber,
            notes: householdContracts.notes,
          })
          .from(householdContracts)
          .where(inArray(householdContracts.userId, survivingList));

  const receiptRows =
    survivingList.length === 0
      ? []
      : await tx
          .select({
            id: budgetReceiptLines.id,
            userId: budgetReceiptLines.userId,
            title: budgetReceiptLines.title,
          })
          .from(budgetReceiptLines)
          .where(inArray(budgetReceiptLines.userId, survivingList));

  const planRows =
    survivingList.length === 0
      ? []
      : await tx
          .select({
            id: budgetEntries.id,
            userId: budgetEntries.userId,
            notes: budgetEntries.notes,
          })
          .from(budgetEntries)
          .where(inArray(budgetEntries.userId, survivingList));

  const destinationFor = async (
    userId: string,
  ): Promise<Destination | null> => {
    if (!kekPresent) return null;
    return destinationForUser(tx, userId, householdId, cache);
  };

  const accountStrict = fromDek !== null;
  let accountsMoved = 0;
  let statementsMoved = 0;
  let budgetMoved = 0;
  let holdersMoved = 0;
  let contractsMoved = 0;
  let receiptsMoved = 0;
  let planNotesMoved = 0;

  for (const row of statementRows) {
    if (row.userId === departingUserId) continue;
    const moved = moveField(
      row.iban,
      fromDek,
      householdId,
      await destinationFor(row.userId),
      accountStrict,
    );
    if (!moved.changed || !moved.value) continue;
    await tx
      .update(accountStatements)
      .set({ iban: moved.value })
      .where(eq(accountStatements.id, row.id));
    statementsMoved += 1;
  }

  for (const row of budgetRows) {
    if (row.userId === departingUserId) continue;
    const destination = await destinationFor(row.userId);
    const payee = moveField(
      row.payee,
      fromDek,
      householdId,
      destination,
      accountStrict,
    );
    const bankPayee = moveField(
      row.bankPayee,
      fromDek,
      householdId,
      destination,
      accountStrict,
    );
    const notes = moveField(
      row.notes,
      fromDek,
      householdId,
      destination,
      accountStrict,
    );
    if (!payee.changed && !bankPayee.changed && !notes.changed) continue;
    await tx
      .update(budgetTransactions)
      .set({
        ...(payee.changed ? { payee: payee.value ?? "" } : {}),
        ...(bankPayee.changed ? { bankPayee: bankPayee.value } : {}),
        ...(notes.changed ? { notes: notes.value } : {}),
      })
      .where(eq(budgetTransactions.id, row.id));
    budgetMoved += 1;
  }

  for (const row of accountRows) {
    if (row.userId === departingUserId) {
      await tx
        .update(accounts)
        .set({ householdId: null })
        .where(eq(accounts.id, row.id));
      continue;
    }
    const destination = await destinationFor(row.userId);
    const iban = moveField(
      row.iban,
      fromDek,
      householdId,
      destination,
      accountStrict,
    );
    const notes = moveField(
      row.notes,
      fromDek,
      householdId,
      destination,
      accountStrict,
    );
    await tx
      .update(accounts)
      .set({
        householdId: destination?.householdId ?? null,
        ...(iban.changed ? { iban: iban.value } : {}),
        ...(notes.changed ? { notes: notes.value } : {}),
      })
      .where(eq(accounts.id, row.id));
    if (iban.changed || notes.changed) accountsMoved += 1;
  }

  for (const row of holderRows) {
    const destination = await destinationFor(row.userId);
    const moved = moveField(
      row.remoteHolderName,
      fromDek,
      householdId,
      destination,
      false,
    );
    if (!moved.changed) continue;
    await tx
      .update(bankAisConnections)
      .set({ remoteHolderName: moved.value })
      .where(eq(bankAisConnections.id, row.id));
    holdersMoved += 1;
  }

  for (const row of contractRows) {
    const destination = await destinationFor(row.userId);
    const customerNumber = moveField(
      row.customerNumber,
      fromDek,
      householdId,
      destination,
      false,
    );
    const notes = moveField(
      row.notes,
      fromDek,
      householdId,
      destination,
      false,
    );
    if (!customerNumber.changed && !notes.changed) continue;
    await tx
      .update(householdContracts)
      .set({
        ...(customerNumber.changed
          ? { customerNumber: customerNumber.value }
          : {}),
        ...(notes.changed ? { notes: notes.value } : {}),
      })
      .where(eq(householdContracts.id, row.id));
    contractsMoved += 1;
  }

  for (const row of receiptRows) {
    const destination = await destinationFor(row.userId);
    const moved = moveField(
      row.title,
      fromDek,
      householdId,
      destination,
      false,
    );
    if (!moved.changed || moved.value == null) continue;
    await tx
      .update(budgetReceiptLines)
      .set({ title: moved.value })
      .where(eq(budgetReceiptLines.id, row.id));
    receiptsMoved += 1;
  }

  for (const row of planRows) {
    const destination = await destinationFor(row.userId);
    const moved = moveField(
      row.notes,
      fromDek,
      householdId,
      destination,
      false,
    );
    if (!moved.changed) continue;
    await tx
      .update(budgetEntries)
      .set({ notes: moved.value })
      .where(eq(budgetEntries.id, row.id));
    planNotesMoved += 1;
  }

  logger.info("book.envelope.rekey_before_delete", {
    householdId,
    departing: Boolean(departingUserId),
    destinations: cache.size,
    accountsMoved,
    statementsMoved,
    budgetMoved,
    holdersMoved,
    contractsMoved,
    receiptsMoved,
    planNotesMoved,
  });
}

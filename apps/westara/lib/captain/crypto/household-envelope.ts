import "server-only";

import { and, eq, inArray, isNull } from "drizzle-orm";
import { DomainError } from "@/lib/api/domain-error-shared";
import {
  bookEnvelopeEnabled,
  encryptBookField,
  mintBookDek,
  resolveBookSecretsKey,
  revealBookField,
  unwrapBookDekWithConfiguredKeys,
  wrapBookDek,
} from "@/lib/crypto/book-envelope-core";
import { withServiceDb } from "@/lib/db";
import { accounts, householdMembers, households } from "@/lib/db/domain-schema";
import { getDeploymentMode } from "@/lib/deployment/mode";
import { logger } from "@/lib/logger";
import { reportException } from "@/lib/observability/report-exception";

function bookEnvelopeMustSeal(): boolean {
  if (process.env.NODE_ENV !== "production") return false;
  if (process.env.E2E_SKIP_RATE_LIMITS === "true") return false;
  return getDeploymentMode() === "saas";
}

export {
  bookEnvelopeEnabled,
  isBookFieldCiphertext,
  revealBookField,
} from "@/lib/crypto/book-envelope-core";

/** Wrong KEK / AAD must not remint — that would orphan existing ciphertext. */
function unwrapHouseholdDekOrNull(
  wrapped: string,
  householdId: string,
): Buffer | null {
  try {
    return unwrapBookDekWithConfiguredKeys(wrapped, householdId);
  } catch (error) {
    logger.error("book.envelope.unwrap_failed", {
      householdId,
      message: error instanceof Error ? error.message : String(error),
    });
    reportException(error, {
      route: "book-envelope",
      tags: { event: "book.envelope.unwrap_failed" },
    });
    return null;
  }
}

/**
 * Load or mint the household DEK. Uses the owner/service pool so invited
 * members can unwrap while only the wrapped blob is privileged-write.
 */
export async function getHouseholdBookDek(
  householdId: string,
): Promise<Buffer | null> {
  if (!householdId) return null;
  const kek = resolveBookSecretsKey();
  const previous = resolveBookSecretsKey(process.env.BOOK_SECRETS_KEY_PREVIOUS);
  if (!kek && !previous) return null;

  return withServiceDb(async (db) => {
    const [row] = await db
      .select({ wrapped: households.bookDekWrapped })
      .from(households)
      .where(eq(households.id, householdId))
      .limit(1);
    if (!row) return null;
    if (row.wrapped) {
      return unwrapHouseholdDekOrNull(row.wrapped, householdId);
    }
    if (!kek) return null;

    const dek = mintBookDek();
    const wrapped = wrapBookDek(dek, kek, householdId);
    const updated = await db
      .update(households)
      .set({ bookDekWrapped: wrapped })
      .where(
        and(eq(households.id, householdId), isNull(households.bookDekWrapped)),
      )
      .returning({ id: households.id });
    if (updated[0]) return dek;

    const [again] = await db
      .select({ wrapped: households.bookDekWrapped })
      .from(households)
      .where(eq(households.id, householdId))
      .limit(1);
    if (!again?.wrapped) return null;
    return unwrapHouseholdDekOrNull(again.wrapped, householdId);
  });
}

export async function loadHouseholdBookDekMap(
  householdIds: readonly string[],
): Promise<Map<string, Buffer>> {
  const unique = [...new Set(householdIds.filter(Boolean))];
  const out = new Map<string, Buffer>();
  if (unique.length === 0 || !bookEnvelopeEnabled()) return out;

  await Promise.all(
    unique.map(async (id) => {
      const dek = await getHouseholdBookDek(id);
      if (dek) out.set(id, dek);
    }),
  );
  return out;
}

/** Seal with an already-loaded DEK (null = unavailable) — no DB round trip. */
export function encryptHouseholdBookFieldWithDek(
  householdId: string,
  dek: Buffer | null,
  plaintext: string | null | undefined,
): string | null {
  const value = plaintext?.trim() || null;
  if (!value) return null;
  if (!householdId) return value;
  if (!dek) {
    if (bookEnvelopeMustSeal()) {
      throw new DomainError("BOOK_ENCRYPTION_UNAVAILABLE", {
        httpStatus: 503,
      });
    }
    return value;
  }
  return encryptBookField(value, dek, householdId);
}

export async function encryptHouseholdBookField(
  householdId: string,
  plaintext: string | null | undefined,
): Promise<string | null> {
  const value = plaintext?.trim() || null;
  if (!value) return null;
  if (!householdId) return value;
  const dek = await getHouseholdBookDek(householdId);
  return encryptHouseholdBookFieldWithDek(householdId, dek, value);
}

/**
 * Data-scope household for book fields (invited household first, else owned).
 * Matches getHouseholdForDataScope so All/Person can unwrap member rows.
 */
export async function loadUserBookHouseholdIdMap(
  userIds: readonly string[],
): Promise<Map<string, string>> {
  const unique = [...new Set(userIds.filter(Boolean))];
  const out = new Map<string, string>();
  if (unique.length === 0) return out;

  return withServiceDb(async (db) => {
    const rows = await db
      .select({
        userId: householdMembers.userId,
        householdId: households.id,
        ownerId: households.ownerId,
        joinedAt: householdMembers.joinedAt,
      })
      .from(householdMembers)
      .innerJoin(households, eq(householdMembers.householdId, households.id))
      .where(inArray(householdMembers.userId, unique));

    const byUser = new Map<string, typeof rows>();
    for (const row of rows) {
      const list = byUser.get(row.userId) ?? [];
      list.push(row);
      byUser.set(row.userId, list);
    }

    for (const [userId, list] of byUser) {
      list.sort((a, b) => b.joinedAt.getTime() - a.joinedAt.getTime());
      const invited = list.find((row) => row.ownerId !== userId);
      const chosen = invited ?? list[0];
      if (chosen) out.set(userId, chosen.householdId);
    }
    return out;
  });
}

export async function getBookHouseholdIdForUser(
  userId: string,
): Promise<string | null> {
  if (!userId) return null;
  const map = await loadUserBookHouseholdIdMap([userId]);
  return map.get(userId) ?? null;
}

export async function attachUserBookHouseholdIds<T extends { userId: string }>(
  rows: T[],
): Promise<Array<T & { householdId: string | null }>> {
  const map = await loadUserBookHouseholdIdMap(rows.map((row) => row.userId));
  return rows.map((row) => ({
    ...row,
    householdId: map.get(row.userId) ?? null,
  }));
}

export async function revealRowsBookFields<
  T extends { householdId?: string | null },
>(rows: T[], fields: readonly (keyof T)[]): Promise<T[]> {
  if (rows.length === 0 || fields.length === 0) return rows;
  const deks = await loadHouseholdBookDekMap(
    rows.map((row) => row.householdId ?? ""),
  );
  return revealRowsBookFieldsWithDeks(rows, fields, deks);
}

export async function revealRowsBookIban<
  T extends { householdId?: string | null; iban?: string | null },
>(rows: T[]): Promise<T[]> {
  return revealRowsBookFields(rows, ["iban"]);
}

export async function revealRowsBookHolderName<
  T extends {
    householdId?: string | null;
    remoteHolderName?: string | null;
  },
>(rows: T[]): Promise<T[]> {
  return revealRowsBookFields(rows, ["remoteHolderName"]);
}

export async function revealRowsAccountBookFields<
  T extends {
    householdId?: string | null;
    iban?: string | null;
    notes?: string | null;
    name?: string | null;
  },
>(rows: T[]): Promise<T[]> {
  return revealRowsBookFields(rows, ["iban", "notes", "name"]);
}

export async function loadAccountBookHouseholdIdMap(
  accountIds: readonly string[],
): Promise<Map<string, string>> {
  const unique = [...new Set(accountIds.filter(Boolean))];
  const out = new Map<string, string>();
  if (unique.length === 0) return out;
  return withServiceDb(async (db) => {
    const rows = await db
      .select({ id: accounts.id, householdId: accounts.householdId })
      .from(accounts)
      .where(inArray(accounts.id, unique));
    for (const row of rows) {
      if (row.householdId) out.set(row.id, row.householdId);
    }
    return out;
  });
}

export type PreloadedBookKeys = {
  householdByAccount: ReadonlyMap<string, string>;
  deks: ReadonlyMap<string, Buffer>;
};

function revealRowsBookFieldsWithDeks<
  T extends { householdId?: string | null },
>(
  rows: T[],
  fields: readonly (keyof T)[],
  deks: ReadonlyMap<string, Buffer>,
): T[] {
  return rows.map((row) => {
    const householdId = row.householdId ?? "";
    if (!householdId) return row;
    const dek = deks.get(householdId) ?? null;
    let next: T | null = null;
    for (const field of fields) {
      const value = row[field];
      if (typeof value !== "string" || !value) continue;
      const revealed = revealBookField(value, dek, householdId);
      if (revealed === value) continue;
      if (!next) next = { ...row };
      next[field] = revealed as T[typeof field];
    }
    return next ?? row;
  });
}

/**
 * Load account → household and household → DEK once, outside per-row loops,
 * so bulk writes never open owner-pool queries per row inside a transaction.
 */
export async function loadBudgetBookKeys(
  accountIds: readonly string[],
): Promise<PreloadedBookKeys> {
  const householdByAccount = await loadAccountBookHouseholdIdMap(accountIds);
  const deks = await loadHouseholdBookDekMap([...householdByAccount.values()]);
  return { householdByAccount, deks };
}

export async function revealBudgetTransactionRows<
  T extends {
    accountId?: string | null;
    payee?: string | null;
    bankPayee?: string | null;
    notes?: string | null;
  },
>(rows: T[], preloaded?: PreloadedBookKeys): Promise<T[]> {
  if (rows.length === 0) return rows;
  const map =
    preloaded?.householdByAccount ??
    (await loadAccountBookHouseholdIdMap(
      rows.map((row) => row.accountId ?? ""),
    ));
  const withHousehold = rows.map((row) => ({
    ...row,
    householdId: (row.accountId && map.get(row.accountId)) ?? null,
  }));
  const fields = ["payee", "bankPayee", "notes"] as const;
  if (preloaded) {
    return revealRowsBookFieldsWithDeks(withHousehold, fields, preloaded.deks);
  }
  return revealRowsBookFields(withHousehold, fields);
}

type BudgetBookFields = {
  payee?: string;
  bankPayee?: string | null;
  notes?: string | null;
};

/** Synchronous seal with a preloaded DEK — same output as sealBudgetBookFields. */
export function sealBudgetBookFieldsWithDek(
  householdId: string | null | undefined,
  dek: Buffer | null,
  fields: BudgetBookFields,
): BudgetBookFields {
  if (!householdId) return fields;
  const out = { ...fields };
  if (fields.payee != null) {
    out.payee =
      encryptHouseholdBookFieldWithDek(householdId, dek, fields.payee) ??
      fields.payee;
  }
  if (fields.bankPayee !== undefined) {
    out.bankPayee = fields.bankPayee
      ? encryptHouseholdBookFieldWithDek(householdId, dek, fields.bankPayee)
      : fields.bankPayee;
  }
  if (fields.notes !== undefined) {
    out.notes = fields.notes
      ? encryptHouseholdBookFieldWithDek(householdId, dek, fields.notes)
      : fields.notes;
  }
  return out;
}

export async function sealBudgetBookFields(
  householdId: string | null | undefined,
  fields: {
    payee?: string;
    bankPayee?: string | null;
    notes?: string | null;
  },
): Promise<{
  payee?: string;
  bankPayee?: string | null;
  notes?: string | null;
}> {
  if (!householdId) return fields;
  const out = { ...fields };
  if (fields.payee != null) {
    out.payee =
      (await encryptHouseholdBookField(householdId, fields.payee)) ??
      fields.payee;
  }
  if (fields.bankPayee !== undefined) {
    out.bankPayee = fields.bankPayee
      ? await encryptHouseholdBookField(householdId, fields.bankPayee)
      : fields.bankPayee;
  }
  if (fields.notes !== undefined) {
    out.notes = fields.notes
      ? await encryptHouseholdBookField(householdId, fields.notes)
      : fields.notes;
  }
  return out;
}

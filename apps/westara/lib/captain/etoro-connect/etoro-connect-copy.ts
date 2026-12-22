import "server-only";

import { and, eq } from "drizzle-orm";
import { syncAccountConnectionStatusFromLiveSources } from "@/lib/captain/accounts/account-link-extras";
import {
  ETORO_COPY_BOOK_NAME,
  ETORO_COPY_BOOK_NAME_LEGACY,
  ETORO_COPY_VENDOR_ID,
  pickLeftoverEtoroCopyBook,
  uniqueCopyBookName,
} from "@/lib/captain/etoro-connect/etoro-connect-copy-book-shared";
import { accounts, etoroConnectCashAccounts } from "@/lib/db/domain-schema";
import { isPostgresUniqueViolation } from "@/lib/db/postgres-error-shared";
import type { CaptainDb } from "@/lib/db/with-user";
import {
  resolveHouseholdLedgerScope,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import { householdPersonWriteFilter } from "@/lib/household/ledger-scope-shared";

export {
  ETORO_COPY_BOOK_NAME,
  ETORO_COPY_VENDOR_ID,
} from "@/lib/captain/etoro-connect/etoro-connect-copy-book-shared";

export async function ensureEtoroCopyBook(input: {
  userId: string;
  connectionId: string;
  depotAccountId: string;
  createIfMissing: boolean;
}): Promise<{ accountId: string; name: string } | null> {
  const filter = householdPersonWriteFilter(input.userId);
  const scope = await resolveHouseholdLedgerScope(input.userId, filter);

  const existing = await withHouseholdLedgerWrite(scope, async (db) => {
    const [mapped] = await db
      .select({
        accountId: etoroConnectCashAccounts.accountId,
        name: accounts.name,
      })
      .from(etoroConnectCashAccounts)
      .innerJoin(accounts, eq(accounts.id, etoroConnectCashAccounts.accountId))
      .where(
        and(
          eq(etoroConnectCashAccounts.connectionId, input.connectionId),
          eq(etoroConnectCashAccounts.userId, input.userId),
          eq(etoroConnectCashAccounts.vendorAccountId, ETORO_COPY_VENDOR_ID),
        ),
      )
      .limit(1);
    if (mapped) {
      if (mapped.name.trim() === ETORO_COPY_BOOK_NAME_LEGACY) {
        await db
          .update(accounts)
          .set({ name: ETORO_COPY_BOOK_NAME, updatedAt: new Date() })
          .where(eq(accounts.id, mapped.accountId));
        return {
          kind: "mapped" as const,
          accountId: mapped.accountId,
          name: ETORO_COPY_BOOK_NAME,
        };
      }
      return { kind: "mapped" as const, ...mapped };
    }

    const leftovers = await db
      .select({
        id: accounts.id,
        name: accounts.name,
        institutionName: accounts.institutionName,
      })
      .from(accounts)
      .where(
        and(
          eq(accounts.userId, input.userId),
          eq(accounts.accountType, "bank_portfolio"),
        ),
      );
    const mappedIds = await db
      .select({ accountId: etoroConnectCashAccounts.accountId })
      .from(etoroConnectCashAccounts)
      .where(eq(etoroConnectCashAccounts.userId, input.userId));
    const leftover = pickLeftoverEtoroCopyBook({
      depotAccountId: input.depotAccountId,
      takenIds: new Set(mappedIds.map((row) => row.accountId)),
      shells: leftovers,
    });
    const [depot] = await db
      .select({
        ownerLabel: accounts.ownerLabel,
        nativeCurrency: accounts.nativeCurrency,
      })
      .from(accounts)
      .where(eq(accounts.id, input.depotAccountId))
      .limit(1);
    return {
      kind: "search" as const,
      leftover,
      takenNames: leftovers.map((row) => row.name),
      ownerLabel: depot?.ownerLabel ?? null,
      nativeCurrency: depot?.nativeCurrency ?? "EUR",
    };
  });

  if (existing.kind === "mapped") {
    return { accountId: existing.accountId, name: existing.name };
  }
  if (!input.createIfMissing) return null;

  const leftover = existing.leftover;
  if (leftover) {
    const attached = await withHouseholdLedgerWrite(scope, async (db) => {
      const mappedId = await insertCopyBookMap(db, {
        userId: input.userId,
        connectionId: input.connectionId,
        accountId: leftover.id,
      });
      if (mappedId !== leftover.id) {
        return mappedId ? loadCopyBookMap(db, input) : null;
      }
      const name = await renameLegacyCopyBook(db, leftover);
      await syncAccountConnectionStatusFromLiveSources(
        db,
        input.userId,
        leftover.id,
      );
      return { accountId: leftover.id, name };
    });
    if (attached) return attached;
  }

  const { createAccountSettings } = await import("@/lib/captain/accounts");
  const displayName = uniqueCopyBookName(existing.takenNames);
  const shell = await createAccountSettings(
    input.userId,
    {
      name: displayName,
      accountType: "bank_portfolio",
      nativeCurrency: existing.nativeCurrency,
      institutionName: "eToro",
      ownerLabel: existing.ownerLabel,
    },
    filter,
  );
  return withHouseholdLedgerWrite(scope, async (db) => {
    const mappedId = await insertCopyBookMap(db, {
      userId: input.userId,
      connectionId: input.connectionId,
      accountId: shell.id,
    });
    const book =
      mappedId && mappedId !== shell.id
        ? ((await loadCopyBookMap(db, input)) ?? {
            accountId: mappedId,
            name: displayName,
          })
        : { accountId: shell.id, name: displayName };
    await syncAccountConnectionStatusFromLiveSources(
      db,
      input.userId,
      book.accountId,
    );
    return book;
  });
}

async function loadCopyBookMap(
  db: CaptainDb,
  input: { userId: string; connectionId: string },
): Promise<{ accountId: string; name: string } | null> {
  const [mapped] = await db
    .select({
      accountId: etoroConnectCashAccounts.accountId,
      name: accounts.name,
    })
    .from(etoroConnectCashAccounts)
    .innerJoin(accounts, eq(accounts.id, etoroConnectCashAccounts.accountId))
    .where(
      and(
        eq(etoroConnectCashAccounts.connectionId, input.connectionId),
        eq(etoroConnectCashAccounts.userId, input.userId),
        eq(etoroConnectCashAccounts.vendorAccountId, ETORO_COPY_VENDOR_ID),
      ),
    )
    .limit(1);
  return mapped ?? null;
}

async function insertCopyBookMap(
  db: CaptainDb,
  input: { userId: string; connectionId: string; accountId: string },
): Promise<string | null> {
  try {
    await db.insert(etoroConnectCashAccounts).values({
      userId: input.userId,
      connectionId: input.connectionId,
      accountId: input.accountId,
      vendorAccountId: ETORO_COPY_VENDOR_ID,
      currency: "COPY",
    });
    return input.accountId;
  } catch (err) {
    if (!isPostgresUniqueViolation(err)) throw err;
    const mapped = await loadCopyBookMap(db, input);
    return mapped?.accountId ?? null;
  }
}

async function renameLegacyCopyBook(
  db: CaptainDb,
  leftover: { id: string; name: string },
): Promise<string> {
  if (leftover.name.trim() !== ETORO_COPY_BOOK_NAME_LEGACY) {
    return leftover.name;
  }
  await db
    .update(accounts)
    .set({ name: ETORO_COPY_BOOK_NAME, updatedAt: new Date() })
    .where(eq(accounts.id, leftover.id));
  return ETORO_COPY_BOOK_NAME;
}

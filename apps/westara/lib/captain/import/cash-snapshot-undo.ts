import "server-only";

import { and, eq, inArray, sql } from "drizzle-orm";

import {
  openingBalanceTransactionValues,
  readCanonicalCashOpeningBalance,
  rebuildAllHoldingsWithDb,
} from "@/lib/captain/fleet/holdings-projection";
import { revalidateFleetBridgeCachesForActorAndOwner } from "@/lib/captain/fleet/invalidate-fleet-caches";
import { getHistoricalFxRate } from "@/lib/captain/fx/fx-service";
import { DEFAULT_PORTFOLIO_BASE } from "@/lib/captain/fx/fx-shared";
import {
  assertCashSnapshotAccountGuards,
  type CashSnapshotPrevious,
} from "@/lib/captain/import/cash-snapshot";
import { verifyCashSnapshotUndoToken } from "@/lib/captain/import/cash-snapshot-undo-token";
import { formatImportCashLogbookNameForLocale } from "@/lib/captain/import/import-copy-server";
import { applyCachedPricesInDb } from "@/lib/captain/pricing/price-service";
import { profiles } from "@/lib/db/auth-schema";
import { accounts, transactions } from "@/lib/db/domain-schema";
import { authSecret } from "@/lib/env";
import {
  assertLedgerWriteUserId,
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import {
  canWriteHouseholdLedgerRow,
  type HouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import { HouseholdWriteAccessError } from "@/lib/household/write-access";
import type { CaptainLocale } from "@/lib/i18n/config";

/** Undo refused: the snapshot is no longer the one the import wrote. */
export class CashSnapshotUndoChangedError extends Error {
  readonly code = "undoChanged" as const;
  constructor() {
    super("undoChanged");
    this.name = "CashSnapshotUndoChangedError";
  }
}

/** Undo refused: the token is missing, forged, expired or for other values. */
export class CashSnapshotUndoTokenError extends Error {
  readonly code = "undoToken" as const;
  constructor() {
    super("undoToken");
    this.name = "CashSnapshotUndoTokenError";
  }
}

export type CashSnapshotUndoInput = {
  accountId: string;
  /** Signed by the apply path for exactly these values. */
  token: string;
  /** The snapshot the import wrote. Undo runs only while it is still current. */
  expected: { balanceEur: number; asOfDate: string };
  /** The snapshot before the import; null removes the opening it created. */
  previous: CashSnapshotPrevious | null;
};

function sameMoney(a: number, b: number): boolean {
  return Math.abs(a - b) < 0.005;
}

/**
 * Undo of an automatic Stichtag advance (response-only: the toast holds the
 * previous snapshot). Restores the previous opening, or removes the one the
 * import created, only when the current snapshot still equals `expected`.
 */
export async function undoCashBalanceSnapshot(
  actorUserId: string,
  input: CashSnapshotUndoInput,
  options?: {
    locale?: CaptainLocale;
    personFilter?: HouseholdPersonFilter;
    /** Test seam; defaults to the server auth secret. */
    secret?: string;
  },
): Promise<{ accountId: string; restored: CashSnapshotPrevious | null }> {
  const locale = options?.locale ?? "en";
  // Only values the server itself wrote and replaced (S2-1). Checked before
  // any read or write.
  const secret = options?.secret ?? authSecret();
  if (
    !verifyCashSnapshotUndoToken(
      input.token,
      actorUserId,
      {
        accountId: input.accountId,
        expected: input.expected,
        previous: input.previous,
      },
      secret,
    )
  ) {
    throw new CashSnapshotUndoTokenError();
  }
  const scope = await resolveHouseholdLedgerScope(
    actorUserId,
    options?.personFilter ?? { kind: "all" },
  );
  assertLedgerWriteUserId(scope);
  const userId = await withHouseholdLedgerWrite(scope, async (db) => {
    const [account] = await db
      .select({
        id: accounts.id,
        userId: accounts.userId,
        name: accounts.name,
        accountType: accounts.accountType,
        nativeCurrency: accounts.nativeCurrency,
      })
      .from(accounts)
      .where(
        and(
          eq(accounts.id, input.accountId),
          ledgerUserIdPredicate(accounts.userId, scope.filterUserIds),
        ),
      )
      // Same account-row lock as the apply path: an undo and a concurrent
      // snapshot cannot interleave their opening read and write.
      .for("update");
    if (!account) throw new CashSnapshotUndoChangedError();
    if (
      !canWriteHouseholdLedgerRow({
        actorUserId: scope.actorUserId,
        actorRole: scope.role,
        rowUserId: account.userId,
        filter: scope.filter,
      })
    ) {
      throw new HouseholdWriteAccessError();
    }
    // Same account guards as the apply path (cash host, EUR, card-positive).
    assertCashSnapshotAccountGuards(account, input.previous?.balanceEur ?? 0);
    const ownerId = account.userId;
    // Second lock (accounts → transactions order): writers that edit the
    // opening without the account lock (logbook, connectors) cannot change it
    // between this compare and the write below (S3-1).
    const current = await readCanonicalCashOpeningBalance(
      db,
      ownerId,
      input.accountId,
      "EUR",
      { forUpdate: true },
    );
    if (
      !current ||
      current.transactionDate !== input.expected.asOfDate ||
      !sameMoney(current.quantity, input.expected.balanceEur)
    ) {
      throw new CashSnapshotUndoChangedError();
    }
    // Compare-and-swap on the locked row: only the exact snapshot undo checked.
    const unchanged = and(
      eq(transactions.id, current.id),
      eq(transactions.userId, ownerId),
      eq(transactions.accountId, input.accountId),
      eq(transactions.transactionType, "opening_balance"),
      eq(transactions.transactionDate, input.expected.asOfDate),
      sql`abs(${transactions.quantity} - ${String(input.expected.balanceEur)}::numeric) < 0.005`,
    );
    const previous = input.previous;
    if (previous) {
      const [profile] = await db
        .select({ baseCurrency: profiles.baseCurrency })
        .from(profiles)
        .where(eq(profiles.id, ownerId))
        .limit(1);
      const base =
        profile?.baseCurrency?.trim().toUpperCase() || DEFAULT_PORTFOLIO_BASE;
      const fxRate = await getHistoricalFxRate("EUR", base, previous.asOfDate);
      // Same row values as upsertOpeningBalanceTransaction.
      const built = openingBalanceTransactionValues(ownerId, {
        accountId: input.accountId,
        symbol: "EUR",
        name: formatImportCashLogbookNameForLocale(locale),
        quantity: previous.balanceEur,
        avgCost: 1,
        transactionDate: previous.asOfDate,
        notes: previous.notes,
        fxRate,
        amountBase: previous.balanceEur * fxRate,
      });
      if (!built) throw new CashSnapshotUndoChangedError();
      const updated = await db
        .update(transactions)
        // updated_at = created_at of this row: the restore must not count as a
        // cash save "after" a statement the original write preceded, or the
        // /accounts statement gap would stay hidden after Undo.
        .set({ ...built.values, updatedAt: sql`${transactions.createdAt}` })
        .where(unchanged)
        .returning({ id: transactions.id });
      if (updated.length === 0) throw new CashSnapshotUndoChangedError();
      // Collapse duplicate openings, as the upsert does (all locked above).
      if (current.siblingIds.length > 0) {
        await db
          .delete(transactions)
          .where(
            and(
              eq(transactions.userId, ownerId),
              inArray(transactions.id, current.siblingIds),
            ),
          );
      }
    } else {
      // First snapshot came from the import: remove exactly that row.
      const deleted = await db
        .delete(transactions)
        .where(unchanged)
        .returning({ id: transactions.id });
      if (deleted.length === 0) throw new CashSnapshotUndoChangedError();
    }
    await rebuildAllHoldingsWithDb(db, ownerId);
    await applyCachedPricesInDb(db, ownerId);
    return ownerId;
  });
  await revalidateFleetBridgeCachesForActorAndOwner(actorUserId, userId);
  return { accountId: input.accountId, restored: input.previous };
}

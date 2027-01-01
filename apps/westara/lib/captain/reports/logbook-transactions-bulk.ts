import "server-only";

import { and, eq, inArray } from "drizzle-orm";

import type { AssetClass } from "@/lib/captain/core/types";
import { isLogbookCashSymbol } from "@/lib/captain/pricing/instrument-identity-shared";
import { upsertUserInstrumentInDb } from "@/lib/captain/pricing/instruments";
import {
  type BulkInstrumentFeedRef,
  collectOldSymbolsForRename,
  pickInstrumentFeedSourceForRename,
} from "@/lib/captain/reports/logbook-bulk-instrument-feed-shared";
import {
  normalizeLogbookName,
  normalizeLogbookSymbol,
} from "@/lib/captain/reports/logbook-form-shared";
import { assertNotPortemonnaieLogbookWrite } from "@/lib/captain/reports/logbook-portemonnaie";
import {
  accountExists,
  loadLinkedNameInstruments,
  type PositionKey,
  rebuildPositionKeys,
  syncLinkedNamesForSymbol,
} from "@/lib/captain/reports/logbook-transactions-internal";
import type {
  BulkPatchLogbookIdentifierField,
  BulkPatchLogbookIdentifiersInput,
} from "@/lib/captain/reports/logbook-transactions-types";
import {
  holdings,
  transactions,
  userInstruments,
} from "@/lib/db/domain-schema";
import type { CaptainDb } from "@/lib/db/with-user";
import { assertSymbolQuotaForSymbols } from "@/lib/entitlements/symbol-quota";
import {
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import {
  canWriteHouseholdLedgerRow,
  type HouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";

export async function bulkPatchLogbookIdentifiers(
  actorUserId: string,
  transactionIds: string[],
  fields: BulkPatchLogbookIdentifierField[],
  patch: BulkPatchLogbookIdentifiersInput,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<number> {
  if (transactionIds.length === 0 || fields.length === 0) return 0;

  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return 0;

  const nextSymbol =
    fields.includes("symbol") && patch.symbol
      ? normalizeLogbookSymbol(patch.symbol)
      : null;
  if (fields.includes("symbol") && !nextSymbol) {
    throw new Error("INVALID_SYMBOL");
  }

  const nextAccountId =
    fields.includes("accountId") && patch.accountId
      ? patch.accountId.trim()
      : null;

  return withHouseholdLedgerWrite(scope, async (db) => {
    const candidates = await db
      .select({
        id: transactions.id,
        userId: transactions.userId,
        accountId: transactions.accountId,
        symbol: transactions.symbol,
      })
      .from(transactions)
      .where(
        and(
          ledgerUserIdPredicate(transactions.userId, scope.filterUserIds),
          inArray(transactions.id, transactionIds),
        ),
      );

    const targets = candidates.filter((row) =>
      canWriteHouseholdLedgerRow({
        actorUserId: scope.actorUserId,
        actorRole: scope.role,
        rowUserId: row.userId,
        filter: scope.filter,
      }),
    );

    if (targets.length === 0) return 0;
    await assertNotPortemonnaieLogbookWrite(db, [
      nextAccountId,
      ...targets.map((row) => row.accountId),
    ]);

    if (nextSymbol && targets.some((row) => row.symbol !== nextSymbol)) {
      // A full rename of the only symbol still charges one slot: the old
      // symbol is still on the books until this write rebuilds holdings.
      await assertSymbolQuotaForSymbols(actorUserId, [nextSymbol]);
    }

    const accountOkByOwner = new Map<string, boolean>();
    const rebuildByOwner = new Map<string, PositionKey[]>();
    const previousSymbolsByOwner = new Map<string, string[]>();

    for (const row of targets) {
      if (nextAccountId) {
        let ok = accountOkByOwner.get(row.userId);
        if (ok == null) {
          ok = await accountExists(db, row.userId, nextAccountId);
          accountOkByOwner.set(row.userId, ok);
        }
        if (!ok) throw new Error("ACCOUNT_NOT_FOUND");
      }

      const updates: {
        accountId?: string;
        symbol?: string;
        name?: string | null;
        exchange?: string | null;
        updatedAt: Date;
      } = { updatedAt: new Date() };

      const finalAccountId = nextAccountId ?? row.accountId;
      const finalSymbol = nextSymbol ?? row.symbol;
      const rebuildKeys = rebuildByOwner.get(row.userId) ?? [];

      if (finalAccountId !== row.accountId || finalSymbol !== row.symbol) {
        rebuildKeys.push({ accountId: row.accountId, symbol: row.symbol });
        rebuildKeys.push({
          accountId: finalAccountId,
          symbol: finalSymbol,
        });
      }
      if (nextAccountId && nextAccountId !== row.accountId) {
        updates.accountId = nextAccountId;
      }
      if (nextSymbol && nextSymbol !== row.symbol) {
        updates.symbol = nextSymbol;
      }
      if (fields.includes("name")) {
        updates.name = normalizeLogbookName(patch.name ?? "");
      }
      if (fields.includes("exchange")) {
        updates.exchange = patch.exchange?.trim() || null;
      }

      await db
        .update(transactions)
        .set(updates)
        .where(
          and(eq(transactions.id, row.id), eq(transactions.userId, row.userId)),
        );

      rebuildKeys.push({
        accountId: finalAccountId,
        symbol: finalSymbol,
      });
      rebuildByOwner.set(row.userId, rebuildKeys);

      const previous = previousSymbolsByOwner.get(row.userId) ?? [];
      previous.push(row.symbol);
      previousSymbolsByOwner.set(row.userId, previous);
    }

    if (fields.includes("name")) {
      const normalizedName = normalizeLogbookName(patch.name ?? "");
      const targetsByOwner = new Map<string, typeof targets>();
      for (const row of targets) {
        const list = targetsByOwner.get(row.userId) ?? [];
        list.push(row);
        targetsByOwner.set(row.userId, list);
      }
      for (const [userId, ownerRows] of targetsByOwner) {
        const [instrumentRows, holdingRows] = await Promise.all([
          loadLinkedNameInstruments(db, userId),
          db
            .select({ symbol: holdings.symbol })
            .from(holdings)
            .where(eq(holdings.userId, userId)),
        ]);
        const holdingSymbolList = holdingRows.map((row) => row.symbol);
        const symbolsForNameSync = new Set(
          ownerRows.map((row) => nextSymbol ?? row.symbol),
        );
        const rebuildKeys = rebuildByOwner.get(userId) ?? [];
        for (const symbol of symbolsForNameSync) {
          const linked = await syncLinkedNamesForSymbol(
            db,
            userId,
            symbol,
            normalizedName,
            Promise.resolve(instrumentRows),
            Promise.resolve(holdingSymbolList),
          );
          for (const row of ownerRows) {
            const accountId = nextAccountId ?? row.accountId;
            for (const linkedSymbol of linked) {
              rebuildKeys.push({ accountId, symbol: linkedSymbol });
            }
          }
        }
        rebuildByOwner.set(userId, rebuildKeys);
      }
    }

    // Symbol is the logbook label; Price listing lives on user_instruments.
    // Copy feed onto the new Symbol so bulk rename does not orphan live marks.
    if (nextSymbol) {
      for (const [userId, previousSymbols] of previousSymbolsByOwner) {
        await preserveInstrumentFeedOnBulkSymbolRename(
          db,
          userId,
          previousSymbols,
          nextSymbol,
        );
      }
    }

    for (const [userId, rebuildKeys] of rebuildByOwner) {
      await rebuildPositionKeys(db, userId, rebuildKeys);
    }
    return targets.length;
  });
}

/**
 * After bulk Symbol rename: if the new Symbol has no Price listing, copy the
 * best feed from any previous symbols in the patch (e.g. WKN → MSTR).
 */
async function preserveInstrumentFeedOnBulkSymbolRename(
  db: CaptainDb,
  userId: string,
  previousSymbols: string[],
  newSymbol: string,
): Promise<void> {
  const targetSymbol = normalizeLogbookSymbol(newSymbol);
  if (!targetSymbol || isLogbookCashSymbol(targetSymbol)) return;

  const oldSymbols = collectOldSymbolsForRename(previousSymbols, targetSymbol);
  if (oldSymbols.length === 0) return;

  const symbolsToLoad = [...new Set([...oldSymbols, targetSymbol])];
  const rows = await db
    .select({
      symbol: userInstruments.symbol,
      name: userInstruments.name,
      assetClass: userInstruments.assetClass,
      pricingTicker: userInstruments.pricingTicker,
      isin: userInstruments.isin,
      wkn: userInstruments.wkn,
      coingeckoId: userInstruments.coingeckoId,
      quoteVerifiedAt: userInstruments.quoteVerifiedAt,
    })
    .from(userInstruments)
    .where(
      and(
        eq(userInstruments.userId, userId),
        inArray(userInstruments.symbol, symbolsToLoad),
      ),
    );

  const bySymbol = new Map<string, BulkInstrumentFeedRef>();
  for (const row of rows) {
    bySymbol.set(row.symbol.trim().toUpperCase(), {
      symbol: row.symbol,
      name: row.name,
      assetClass: row.assetClass,
      pricingTicker: row.pricingTicker,
      isin: row.isin,
      wkn: row.wkn,
      coingeckoId: row.coingeckoId,
      quoteVerifiedAt: row.quoteVerifiedAt,
    });
  }

  const source = pickInstrumentFeedSourceForRename({
    targetSymbol,
    target: bySymbol.get(targetSymbol) ?? null,
    sources: oldSymbols
      .map((symbol) => bySymbol.get(symbol))
      .filter((row): row is BulkInstrumentFeedRef => row != null),
  });
  if (!source) return;

  const assetClass = source.assetClass as AssetClass;
  try {
    await upsertUserInstrumentInDb(db, userId, {
      symbol: targetSymbol,
      name: source.name,
      assetClass,
      pricingTicker: source.pricingTicker,
      isin: source.isin,
      wkn: source.wkn,
      coingeckoId: source.coingeckoId,
      markQuoteVerified: Boolean(source.quoteVerifiedAt),
    });
  } catch {
    // Invalid instrument shape should not roll back the bulk tx rename.
  }
}

export async function bulkDeleteLogbookTransactions(
  actorUserId: string,
  transactionIds: string[],
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<number> {
  if (transactionIds.length === 0) return 0;

  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return 0;

  return withHouseholdLedgerWrite(scope, async (db) => {
    const candidates = await db
      .select({
        id: transactions.id,
        userId: transactions.userId,
        accountId: transactions.accountId,
        symbol: transactions.symbol,
      })
      .from(transactions)
      .where(
        and(
          ledgerUserIdPredicate(transactions.userId, scope.filterUserIds),
          inArray(transactions.id, transactionIds),
        ),
      );

    const rows = candidates.filter((row) =>
      canWriteHouseholdLedgerRow({
        actorUserId: scope.actorUserId,
        actorRole: scope.role,
        rowUserId: row.userId,
        filter: scope.filter,
      }),
    );
    if (rows.length === 0) return 0;
    await assertNotPortemonnaieLogbookWrite(
      db,
      rows.map((row) => row.accountId),
    );

    const rebuildByOwner = new Map<string, PositionKey[]>();
    for (const row of rows) {
      const keys = rebuildByOwner.get(row.userId) ?? [];
      keys.push({ accountId: row.accountId, symbol: row.symbol });
      rebuildByOwner.set(row.userId, keys);
    }

    const deleted = await db
      .delete(transactions)
      .where(
        and(
          ledgerUserIdPredicate(transactions.userId, [
            ...rebuildByOwner.keys(),
          ]),
          inArray(
            transactions.id,
            rows.map((row) => row.id),
          ),
        ),
      )
      .returning({ id: transactions.id });

    for (const [userId, keys] of rebuildByOwner) {
      await rebuildPositionKeys(db, userId, keys);
    }
    return deleted.length;
  });
}

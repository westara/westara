import "server-only";

import { and, eq, inArray, isNull } from "drizzle-orm";

import { mergeConsolidationMarker } from "@/lib/captain/fleet/fleet-consolidation-shared";
import {
  planCrossAccountSymbolConsolidation,
  selectLooseLogbookIdsToMove,
} from "@/lib/captain/fleet/holdings-account-heal-shared";
import { rebuildHoldingForSymbol } from "@/lib/captain/fleet/holdings-projection";
import { applyCachedPricesInDb } from "@/lib/captain/pricing/price-service";
import { holdings, transactions } from "@/lib/db/domain-schema";
import type { CaptainDb } from "@/lib/db/with-user";

function num(value: string | number | null | undefined): number {
  if (value == null) return 0;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

export async function countPendingCrossAccountSymbolSplitsWithDb(
  db: CaptainDb,
  userId: string,
): Promise<number> {
  const symbols = await db
    .selectDistinct({ symbol: transactions.symbol })
    .from(transactions)
    .where(eq(transactions.userId, userId));

  let pending = 0;
  for (const row of symbols) {
    const symbol = row.symbol.trim().toUpperCase();
    if (!symbol) continue;

    const [holdingRows, txRows] = await Promise.all([
      db
        .select({
          accountId: holdings.accountId,
          quantity: holdings.quantity,
        })
        .from(holdings)
        .where(and(eq(holdings.userId, userId), eq(holdings.symbol, symbol))),
      db
        .select({
          accountId: transactions.accountId,
          transactionType: transactions.transactionType,
          importHash: transactions.importHash,
          externalRef: transactions.externalRef,
        })
        .from(transactions)
        .where(
          and(eq(transactions.userId, userId), eq(transactions.symbol, symbol)),
        ),
    ]);

    if (
      planCrossAccountSymbolConsolidation({
        symbol,
        holdings: holdingRows.map((entry) => ({
          accountId: entry.accountId,
          quantity: num(entry.quantity),
        })),
        transactions: txRows,
      })
    ) {
      pending += 1;
    }
  }

  return pending;
}

/**
 * Move loose (no vendor identity) split ticker events onto the depot that
 * already holds the position. CSV / AIS / eToro fills stay on their depot.
 */
export async function healCrossAccountSymbolSplitsWithDb(
  db: CaptainDb,
  userId: string,
  options?: { onlySymbol?: string },
): Promise<number> {
  const onlySymbol = options?.onlySymbol?.trim().toUpperCase() || null;
  const symbols = onlySymbol
    ? [{ symbol: onlySymbol }]
    : await db
        .selectDistinct({ symbol: transactions.symbol })
        .from(transactions)
        .where(eq(transactions.userId, userId));

  let moved = 0;
  const rebuildKeys = new Map<string, { accountId: string; symbol: string }>();
  const consolidationNotes = new Map<
    string,
    { accountId: string; symbol: string; fromAccountIds: string[] }
  >();

  for (const row of symbols) {
    const symbol = row.symbol.trim().toUpperCase();
    if (!symbol) continue;

    const [holdingRows, txRows] = await Promise.all([
      db
        .select({
          accountId: holdings.accountId,
          quantity: holdings.quantity,
        })
        .from(holdings)
        .where(and(eq(holdings.userId, userId), eq(holdings.symbol, symbol))),
      db
        .select({
          id: transactions.id,
          accountId: transactions.accountId,
          transactionType: transactions.transactionType,
          importHash: transactions.importHash,
          externalRef: transactions.externalRef,
        })
        .from(transactions)
        .where(
          and(eq(transactions.userId, userId), eq(transactions.symbol, symbol)),
        ),
    ]);

    const plan = planCrossAccountSymbolConsolidation({
      symbol,
      holdings: holdingRows.map((entry) => ({
        accountId: entry.accountId,
        quantity: num(entry.quantity),
      })),
      transactions: txRows.map((entry) => ({
        accountId: entry.accountId,
        transactionType: entry.transactionType,
        importHash: entry.importHash,
        externalRef: entry.externalRef,
      })),
    });
    if (!plan) continue;

    const idsToMove = selectLooseLogbookIdsToMove({
      moveFromAccountIds: plan.moveFromAccountIds,
      transactions: txRows,
    });
    if (idsToMove.length === 0) continue;

    // Unique (user, account, external_ref|import_hash) only applies when identity
    // is set. Never reassign those rows — empty string is still NOT NULL.
    const movedRows = await db
      .update(transactions)
      .set({
        accountId: plan.canonicalAccountId,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(transactions.userId, userId),
          inArray(transactions.id, idsToMove),
          isNull(transactions.importHash),
          isNull(transactions.externalRef),
        ),
      )
      .returning({ id: transactions.id });
    if (movedRows.length === 0) continue;

    moved += movedRows.length;

    consolidationNotes.set(`${plan.canonicalAccountId}:${symbol}`, {
      accountId: plan.canonicalAccountId,
      symbol,
      fromAccountIds: plan.moveFromAccountIds,
    });

    for (const accountId of [
      plan.canonicalAccountId,
      ...plan.moveFromAccountIds,
    ]) {
      rebuildKeys.set(`${accountId}:${symbol}`, { accountId, symbol });
    }
  }

  for (const key of rebuildKeys.values()) {
    await rebuildHoldingForSymbol(db, userId, key.accountId, key.symbol);
  }

  for (const entry of consolidationNotes.values()) {
    const [holding] = await db
      .select({ id: holdings.id, notes: holdings.notes })
      .from(holdings)
      .where(
        and(
          eq(holdings.userId, userId),
          eq(holdings.accountId, entry.accountId),
          eq(holdings.symbol, entry.symbol),
        ),
      )
      .limit(1);
    if (!holding) continue;

    await db
      .update(holdings)
      .set({
        notes: mergeConsolidationMarker(holding.notes, entry.fromAccountIds),
        updatedAt: new Date(),
      })
      .where(eq(holdings.id, holding.id));
  }

  if (rebuildKeys.size > 0) {
    await applyCachedPricesInDb(db, userId);
  }

  return moved;
}

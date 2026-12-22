import "server-only";

import { and, eq, inArray } from "drizzle-orm";

import { rebuildHoldingForSymbol } from "@/lib/captain/fleet/holdings-projection";
import { transactionImportHash } from "@/lib/captain/import/import-parser";
import {
  findStockSplitPairs,
  formatStockSplitNotes,
} from "@/lib/captain/ledger/stock-split-shared";
import { applyCachedPricesInDb } from "@/lib/captain/pricing/price-service";

import { transactions } from "@/lib/db/domain-schema";
import type { CaptainDb } from "@/lib/db/with-user";

type HealTransactionRow = {
  id: string;
  accountId: string;
  symbol: string;
  name: string | null;
  transactionType: string;
  transactionDate: string;
  quantity: number;
  amountEur: number;
  currency: string;
  fxRate: string | null;
};

export async function countPendingStockSplitPairsWithDb(
  db: CaptainDb,
  userId: string,
): Promise<number> {
  const rows = await loadHealCandidates(db, userId);
  return findStockSplitPairs({
    legs: rows,
    accountKey: (row) => row.accountId,
  }).length;
}

/** Merge legacy transfer in/out split pairs into a single stock_split logbook row. */
export async function healStockSplitPairsWithDb(
  db: CaptainDb,
  userId: string,
): Promise<number> {
  const rows = await loadHealCandidates(db, userId);
  const pairs = findStockSplitPairs({
    legs: rows,
    accountKey: (row) => row.accountId,
  });
  if (pairs.length === 0) return 0;

  const rebuildKeys = new Map<string, { accountId: string; symbol: string }>();

  for (const pair of pairs) {
    const template = pair.in;
    const notes = formatStockSplitNotes(pair.fromQty, pair.toQty);
    const importHash = transactionImportHash({
      date: template.transactionDate,
      account: template.accountId,
      symbol: template.symbol,
      type: "stock_split",
      qty: pair.toQty,
      price: pair.fromQty,
    });

    await db.insert(transactions).values({
      userId,
      accountId: template.accountId,
      symbol: template.symbol,
      name: template.name,
      transactionType: "stock_split",
      quantity: String(pair.toQty),
      price: null,
      amount: "0",
      fee: "0",
      tax: "0",
      currency: template.currency,
      fxRate: template.fxRate ?? "1",
      amountEur: "0",
      feeBase: "0",
      taxBase: "0",
      transactionDate: template.transactionDate,
      exchange: null,
      notes,
      importHash,
    });

    await db
      .delete(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          inArray(transactions.id, [pair.out.id, pair.in.id]),
        ),
      );

    const key = `${template.accountId}:${template.symbol}`;
    rebuildKeys.set(key, {
      accountId: template.accountId,
      symbol: template.symbol,
    });
  }

  for (const key of rebuildKeys.values()) {
    await rebuildHoldingForSymbol(db, userId, key.accountId, key.symbol);
  }

  if (rebuildKeys.size > 0) {
    await applyCachedPricesInDb(db, userId);
  }

  return pairs.length;
}

async function loadHealCandidates(
  db: CaptainDb,
  userId: string,
): Promise<HealTransactionRow[]> {
  const rows = await db
    .select({
      id: transactions.id,
      accountId: transactions.accountId,
      symbol: transactions.symbol,
      name: transactions.name,
      transactionType: transactions.transactionType,
      transactionDate: transactions.transactionDate,
      quantity: transactions.quantity,
      amountEur: transactions.amountEur,
      currency: transactions.currency,
      fxRate: transactions.fxRate,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        inArray(transactions.transactionType, ["transfer_in", "transfer_out"]),
      ),
    );

  return rows.map((row) => ({
    id: row.id,
    accountId: row.accountId,
    symbol: row.symbol,
    name: row.name,
    transactionType: row.transactionType,
    transactionDate: String(row.transactionDate),
    quantity: Number(row.quantity),
    amountEur: Number(row.amountEur),
    currency: row.currency,
    fxRate: row.fxRate,
  }));
}

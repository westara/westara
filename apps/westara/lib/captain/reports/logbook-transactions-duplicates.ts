import "server-only";

import { and, eq, sql } from "drizzle-orm";

import type { TransactionType } from "@/lib/captain/core/types";
import {
  isNearDuplicateLogbookPair,
  type LogbookSoftMatchFields,
} from "@/lib/captain/logbook/logbook-soft-match-shared";
import { normalizeLogbookSymbol } from "@/lib/captain/reports/logbook-form-shared";
import type { LogbookNearDuplicateMatch } from "@/lib/captain/reports/logbook-transactions-types";
import { withServiceDb } from "@/lib/db";
import { transactions } from "@/lib/db/domain-schema";

export async function findLogbookNearDuplicates(
  userId: string,
  input: {
    accountId: string;
    symbol: string;
    transactionType: TransactionType;
    transactionDate: string;
    quantity: number;
    price?: number | null;
  },
): Promise<LogbookNearDuplicateMatch[]> {
  const symbol = normalizeLogbookSymbol(input.symbol);
  if (!symbol) return [];

  return withServiceDb(async (db) => {
    const candidates = await db
      .select({
        id: transactions.id,
        symbol: transactions.symbol,
        transactionType: transactions.transactionType,
        transactionDate: transactions.transactionDate,
        quantity: transactions.quantity,
        price: transactions.price,
        amountEur: transactions.amountEur,
        importHash: transactions.importHash,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.accountId, input.accountId),
          eq(transactions.transactionDate, input.transactionDate),
          sql`upper(${transactions.symbol}) = ${symbol.toUpperCase()}`,
          eq(transactions.transactionType, input.transactionType),
        ),
      );

    const target: LogbookSoftMatchFields = {
      date: input.transactionDate,
      accountKey: input.accountId,
      symbol,
      type: input.transactionType,
      qty: input.quantity,
      price: input.price,
    };

    const matches: LogbookNearDuplicateMatch[] = [];
    for (const row of candidates) {
      const candidate: LogbookSoftMatchFields = {
        date: String(row.transactionDate),
        accountKey: input.accountId,
        symbol: row.symbol,
        type: row.transactionType,
        qty: Number(row.quantity),
        price: row.price != null ? Number(row.price) : null,
      };
      if (!isNearDuplicateLogbookPair(target, candidate)) continue;
      matches.push({
        id: row.id,
        symbol: row.symbol,
        transactionType: row.transactionType,
        transactionDate: String(row.transactionDate),
        quantity: Number(row.quantity),
        price: row.price != null ? Number(row.price) : null,
        amountEur: Number(row.amountEur),
        hasImportHash: Boolean(row.importHash?.trim()),
      });
    }
    return matches;
  });
}

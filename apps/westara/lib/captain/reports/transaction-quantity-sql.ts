import "server-only";

import { sql } from "drizzle-orm";

import { transactions } from "@/lib/db/domain-schema";

/**
 * Per-event signed quantity delta for SQL aggregates — matches transactionQuantityDelta.
 * Opening balance keeps the stored sign (Giro overdraft). stock_split is zero
 * here; ticker-group net qty is overridden via replay in logbook.ts.
 */
export const signedTransactionQuantityExpr = sql`case
  when ${transactions.transactionType} = 'opening_balance'
    then ${transactions.quantity}::numeric
  when ${transactions.transactionType} in ('buy', 'transfer_in')
    then abs(${transactions.quantity}::numeric)
  when ${transactions.transactionType} in ('sell', 'transfer_out')
    then -abs(${transactions.quantity}::numeric)
  else 0
end`;

export const signedTransactionQuantitySum = sql<string>`coalesce(sum(${signedTransactionQuantityExpr}), 0)`;

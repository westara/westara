import "server-only";

import { sql } from "drizzle-orm";

import { transactions } from "@/lib/db/domain-schema";

/**
 * Signed EUR for aggregates — cash-flow convention
 * (matches {@link normalizeTransactionAmountEur}).
 *
 * Outflow (−): buy, fee, transfer_out
 * Inflow (+): sell, dividend, transfer_in
 * opening_balance: sign of `quantity` (amount_eur is stored unsigned), the
 * same rule as `cashWalletLogbookEventValue`; a non-negative quantity is +
 * Zero: stock_split
 */
export const signedTransactionAmountEurExpr = sql`case
  when ${transactions.transactionType} in ('buy', 'transfer_out', 'fee')
    then -abs(${transactions.amountEur}::numeric)
  when ${transactions.transactionType} = 'stock_split'
    then 0::numeric
  when ${transactions.transactionType} = 'opening_balance' and ${transactions.quantity}::numeric < 0
    then -abs(${transactions.amountEur}::numeric)
  else abs(${transactions.amountEur}::numeric)
end`;

export const signedTransactionAmountEurSum = sql<string>`coalesce(sum(${signedTransactionAmountEurExpr}), 0)`;

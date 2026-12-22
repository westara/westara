/**
 * #388 S3-2: logbook EUR aggregates sign an opening_balance by `quantity`,
 * the same rule as `cashWalletLogbookEventValue` (amount_eur is stored
 * unsigned). Rows with a non-negative quantity keep +|amount_eur|.
 */
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import {
  signedTransactionAmountEurExpr,
  signedTransactionAmountEurSum,
} from "@/lib/captain/reports/transaction-amount-sql";

const dialect = new PgDialect();

function flat(query: { sql: string }): string {
  return query.sql.replace(/\s+/g, " ").trim();
}

describe("signedTransactionAmountEurExpr", () => {
  const text = flat(dialect.sqlToQuery(signedTransactionAmountEurExpr));

  it("signs an opening_balance by its quantity", () => {
    expect(text).toContain(
      `when "transactions"."transaction_type" = 'opening_balance' and "transactions"."quantity"::numeric < 0 then -abs("transactions"."amount_eur"::numeric)`,
    );
  });

  it("keeps the outflow, split and default branches", () => {
    expect(text).toContain(
      `when "transactions"."transaction_type" in ('buy', 'transfer_out', 'fee') then -abs("transactions"."amount_eur"::numeric)`,
    );
    expect(text).toContain(
      `when "transactions"."transaction_type" = 'stock_split' then 0::numeric`,
    );
    expect(text).toMatch(
      /opening_balance.*else abs\("transactions"\."amount_eur"::numeric\) end$/,
    );
  });

  it("the sum reuses the same expression", () => {
    const sum = flat(dialect.sqlToQuery(signedTransactionAmountEurSum));
    expect(sum.startsWith("coalesce(sum(case")).toBe(true);
    expect(sum).toContain(`"transactions"."quantity"::numeric < 0`);
  });
});

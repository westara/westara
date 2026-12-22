import { describe, expect, it } from "vitest";

import { summarizeBankCsvRows } from "@/lib/captain/ai/bank-csv-analysis-shared";
import type { BankCsvTransactionRow } from "@/lib/captain/ai/bank-csv-types-shared";

function row(
  input: Pick<BankCsvTransactionRow, "flow" | "category" | "amount"> & {
    id: string;
  },
): BankCsvTransactionRow {
  return {
    id: input.id,
    date: "2026-09-01",
    description: "Synthetic",
    amount: input.amount,
    currency: "EUR",
    flow: input.flow,
    category: input.category,
    flags: [],
  };
}

describe("summarizeBankCsvRows savings rate", () => {
  it("matches the household rate: transfers and savings are not consumption", () => {
    const summary = summarizeBankCsvRows([
      row({
        id: "pay",
        flow: "income",
        category: "Salary — Full-time",
        amount: 1000,
      }),
      row({ id: "food", flow: "expense", category: "Groceries", amount: 200 }),
      row({ id: "save", flow: "expense", category: "Savings", amount: 300 }),
      row({
        id: "move-out",
        flow: "expense",
        category: "Account transfer",
        amount: 50,
      }),
      row({
        id: "move-in",
        flow: "income",
        category: "Account transfer",
        amount: 50,
      }),
    ]);
    expect(summary.totalSpentEur).toBe(550);
    expect(summary.totalIncomeEur).toBe(1050);
    expect(summary.savingsRatePct).toBe(30);
  });
});

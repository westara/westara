import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  budgetTransactionsAccountIdRequiresYear,
  filterBudgetTransactionsByAccountId,
  parseBudgetAccountCashFlow,
  parseBudgetSpendAccountId,
  shouldStripBudgetSpendAccountIdQuery,
  summarizeTransactionsCashFlow,
  yearAllScopedActualsCashFlow,
} from "@/lib/captain/budget/budget-actuals-account-filter-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";

const here = dirname(fileURLToPath(import.meta.url));

const GIRO = "550e8400-e29b-41d4-a716-446655440000";
const SPAR = "6ba7b810-9dad-11d1-80b4-00c04fd430c8";

function row(
  partial: Partial<BudgetTransactionRow> &
    Pick<BudgetTransactionRow, "id" | "accountId" | "flow" | "amount">,
): BudgetTransactionRow {
  return {
    date: "2026-03-15",
    payee: "Cafe",
    category: "Dining",
    notes: null,
    statementId: null,
    importHash: null,
    importNote: null,
    cleared: false,
    transferPairId: null,
    createdAt: "2026-03-15T10:00:00.000Z",
    updatedAt: "2026-03-15T10:00:00.000Z",
    ...partial,
  };
}

describe("parseBudgetSpendAccountId", () => {
  it("accepts a UUID and drops junk", () => {
    expect(parseBudgetSpendAccountId(GIRO)).toBe(GIRO);
    expect(parseBudgetSpendAccountId(` ${GIRO} `)).toBe(GIRO);
    expect(parseBudgetSpendAccountId("cash-1")).toBeNull();
    expect(parseBudgetSpendAccountId("")).toBeNull();
    expect(parseBudgetSpendAccountId(null)).toBeNull();
  });
});

describe("shouldStripBudgetSpendAccountIdQuery", () => {
  it("strips leftover accountId when the raw query is not an Actuals host", () => {
    expect(shouldStripBudgetSpendAccountIdQuery("cash-1", false)).toBe(true);
    expect(shouldStripBudgetSpendAccountIdQuery("not-a-uuid", false)).toBe(
      true,
    );
    expect(shouldStripBudgetSpendAccountIdQuery("", false)).toBe(true);
    expect(shouldStripBudgetSpendAccountIdQuery(undefined, false)).toBe(false);
    expect(shouldStripBudgetSpendAccountIdQuery(GIRO, true)).toBe(false);
    expect(shouldStripBudgetSpendAccountIdQuery(GIRO, false)).toBe(true);
  });
});

describe("budgetTransactionsAccountIdRequiresYear", () => {
  it("GET accountId without year is a validation error", () => {
    expect(budgetTransactionsAccountIdRequiresYear(GIRO, null)).toBe(true);
    expect(budgetTransactionsAccountIdRequiresYear(GIRO, "")).toBe(true);
    expect(budgetTransactionsAccountIdRequiresYear(GIRO, "2026")).toBe(false);
    expect(budgetTransactionsAccountIdRequiresYear(null, null)).toBe(false);
    expect(budgetTransactionsAccountIdRequiresYear(GIRO, null, true)).toBe(
      false,
    );
    expect(budgetTransactionsAccountIdRequiresYear(null, null, true)).toBe(
      false,
    );
  });
});

describe("filterBudgetTransactionsByAccountId", () => {
  const giro = row({
    id: "tx-1",
    accountId: GIRO,
    flow: "expense",
    amount: 12,
  });
  const spar = row({
    id: "tx-2",
    accountId: SPAR,
    flow: "income",
    amount: 40,
  });

  it("returns all rows when no account is set", () => {
    expect(filterBudgetTransactionsByAccountId([giro, spar], null)).toEqual([
      giro,
      spar,
    ]);
  });

  it("keeps only the matching account", () => {
    expect(filterBudgetTransactionsByAccountId([giro, spar], GIRO)).toEqual([
      giro,
    ]);
  });
});

describe("parseBudgetAccountCashFlow", () => {
  it("reads totals and derives net when omitted", () => {
    expect(
      parseBudgetAccountCashFlow({ incomeActual: 10, expenseActual: 4 }),
    ).toEqual({ incomeActual: 10, expenseActual: 4, netActual: 6 });
    expect(parseBudgetAccountCashFlow({ incomeActual: "x" })).toBeNull();
    expect(parseBudgetAccountCashFlow(null)).toBeNull();
  });
});

describe("summarizeTransactionsCashFlow", () => {
  it("sums income and expense independently", () => {
    expect(
      summarizeTransactionsCashFlow([
        row({ id: "a", accountId: GIRO, flow: "income", amount: 100 }),
        row({ id: "b", accountId: GIRO, flow: "expense", amount: 40 }),
        row({ id: "c", accountId: GIRO, flow: "expense", amount: -12 }),
      ]),
    ).toEqual({ incomeActual: 100, expenseActual: 52, netActual: 48 });
  });
});

describe("yearAllScopedActualsCashFlow", () => {
  it("prefers SQL SUM over a capped inbox page", () => {
    const page = Array.from({ length: 500 }, (_, i) =>
      row({
        id: `tx-${i}`,
        accountId: GIRO,
        flow: "income",
        amount: 1,
      }),
    );
    const sql = {
      incomeActual: 1200,
      expenseActual: 80,
      netActual: 1120,
    };
    expect(summarizeTransactionsCashFlow(page)).toEqual({
      incomeActual: 500,
      expenseActual: 0,
      netActual: 500,
    });
    expect(summarizeTransactionsCashFlow(page)).not.toEqual(sql);
    expect(yearAllScopedActualsCashFlow(sql)).toEqual(sql);
    expect(yearAllScopedActualsCashFlow(null)).toBeNull();
  });

  it("spend page and refresh use SQL cash flow, not inbox summarize", () => {
    const spendPage = readFileSync(
      resolve(here, "../../../app/(captain)/budget/spend/page.tsx"),
      "utf8",
    );
    const refresh = readFileSync(
      resolve(here, "budget-refresh-client-shared.ts"),
      "utf8",
    );
    const route = readFileSync(
      resolve(here, "../../../app/api/budget/transactions/route.ts"),
      "utf8",
    );
    const deepDive = readFileSync(
      resolve(here, "../../../components/captain/budget/budget-deep-dive.tsx"),
      "utf8",
    );
    expect(spendPage).toContain("getBudgetAccountCashFlow");
    expect(spendPage).toContain("shouldStripBudgetSpendAccountIdQuery");
    expect(spendPage).not.toContain("summarizeTransactionsCashFlow");
    expect(refresh).toMatch(/accountCashFlow:\s*txPage\.cashFlow/);
    expect(refresh).not.toContain("summarizeTransactionsCashFlow");
    expect(route).toContain("budgetTransactionsAccountIdRequiresYear");
    expect(deepDive).toContain("accountCashFlow");
    expect(deepDive).not.toContain("summarizeTransactionsCashFlow");
  });
});

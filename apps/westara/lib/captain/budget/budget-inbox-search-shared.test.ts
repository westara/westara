import { describe, expect, it } from "vitest";

import { budgetInboxSearchCategoryLabel } from "@/lib/captain/budget/budget-inbox-search-labels-shared";
import {
  budgetTransactionMatchesSearch,
  filterBudgetTransactionsBySearch,
  normalizeBudgetInboxSearchQuery,
} from "@/lib/captain/budget/budget-inbox-search-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";

function row(
  partial: Partial<BudgetTransactionRow> &
    Pick<BudgetTransactionRow, "payee" | "category" | "amount">,
): BudgetTransactionRow {
  return {
    id: partial.id ?? "tx-1",
    date: partial.date ?? "2026-01-29",
    payee: partial.payee,
    amount: partial.amount,
    flow: partial.flow ?? "income",
    category: partial.category,
    notes: partial.notes ?? null,
    accountId: partial.accountId ?? null,
    statementId: partial.statementId ?? null,
    importHash: partial.importHash ?? null,
    importNote: partial.importNote ?? null,
    cleared: partial.cleared ?? false,
    transferPairId: partial.transferPairId ?? null,
    createdAt: partial.createdAt ?? "2026-01-29T00:00:00.000Z",
    updatedAt: partial.updatedAt ?? "2026-01-29T00:00:00.000Z",
  };
}

describe("normalizeBudgetInboxSearchQuery", () => {
  it("trims, lowercases, and caps length", () => {
    expect(normalizeBudgetInboxSearchQuery("  Topicus  ")).toBe("topicus");
    expect(normalizeBudgetInboxSearchQuery("   ")).toBe("");
    expect(normalizeBudgetInboxSearchQuery("a".repeat(100)).length).toBe(64);
  });

  it("collapses extra spaces in the query", () => {
    expect(normalizeBudgetInboxSearchQuery("abo  123456")).toBe("abo 123456");
  });
});

describe("budgetTransactionMatchesSearch", () => {
  const sale = row({
    payee: "WERTPAPIERABRECHNUNG VERKAUF TOPICUS.COM",
    category: "Asset Sale Proceeds",
    amount: 2022.35,
    importNote: "bank csv",
  });

  it("matches frozen bank payee after a display rename", () => {
    expect(
      budgetTransactionMatchesSearch(
        { ...sale, payee: "Rewe", bankPayee: "PAYPAL *REWE SAGT DANKE" },
        "paypal",
      ),
    ).toBe(true);
  });

  it("matches payee substring", () => {
    expect(budgetTransactionMatchesSearch(sale, "topicus")).toBe(true);
    expect(
      budgetTransactionMatchesSearch(
        { ...sale, payee: "Café Müller Łódź" },
        "lodz",
      ),
    ).toBe(true);
    expect(budgetTransactionMatchesSearch(sale, "xyz")).toBe(false);
  });

  it("matches a multi-word query across a remittance newline", () => {
    const stadtwerke = row({
      payee:
        "Stadtwerke Verkehrsgesellschaft mbH\nAbo 123456-2-082026-1 V-123456-2",
      category: "Subscriptions",
      amount: 49,
    });
    expect(budgetTransactionMatchesSearch(stadtwerke, "abo 123456")).toBe(true);
  });

  it("matches localized category label", () => {
    expect(
      budgetTransactionMatchesSearch(sale, "verkauf", {
        categoryLabel: "Verkaufserlöse",
      }),
    ).toBe(true);
  });

  it("matches amount and date", () => {
    expect(budgetTransactionMatchesSearch(sale, "2022.35")).toBe(true);
    expect(budgetTransactionMatchesSearch(sale, "2026-01")).toBe(true);
  });

  it("matches notes and the German groceries label", () => {
    expect(
      budgetTransactionMatchesSearch(
        row({
          payee: "Cafe",
          category: "Other",
          amount: 4,
          notes: "invoice 88",
        }),
        "invoice",
      ),
    ).toBe(true);
    const label = budgetInboxSearchCategoryLabel("Groceries", "de");
    expect(label).toContain("Lebensmittel");
    expect(
      budgetTransactionMatchesSearch(
        row({ payee: "REWE", category: "Groceries", amount: 12 }),
        "lebensmittel",
        { categoryLabel: label },
      ),
    ).toBe(true);
  });

  it("matches account label from Account column", () => {
    expect(
      budgetTransactionMatchesSearch(
        row({
          payee: "REWE",
          category: "Groceries",
          amount: 12,
          accountId: "a1",
        }),
        "giro",
        { accountLabel: "Giro Haushalt" },
      ),
    ).toBe(true);
  });

  it("empty query matches all", () => {
    expect(budgetTransactionMatchesSearch(sale, "")).toBe(true);
  });
});

describe("filterBudgetTransactionsBySearch", () => {
  const rows = [
    row({
      id: "a",
      payee: "REWE",
      category: "Groceries",
      amount: 40,
      flow: "expense",
    }),
    row({
      id: "b",
      payee: "TOPICUS",
      category: "Asset Sale Proceeds",
      amount: 2022.35,
      flow: "income",
    }),
  ];

  it("returns all when query empty", () => {
    expect(filterBudgetTransactionsBySearch(rows, "")).toHaveLength(2);
  });

  it("filters with category label helper", () => {
    const filtered = filterBudgetTransactionsBySearch(rows, "verkauf", {
      categoryLabel: (c) =>
        c === "Asset Sale Proceeds" ? "Verkaufserlöse" : c,
    });
    expect(filtered.map((r) => r.id)).toEqual(["b"]);
  });
});

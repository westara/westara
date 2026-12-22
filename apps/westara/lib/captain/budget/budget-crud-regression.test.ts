/**
 * Regression locks for budget CRUD bugs found/fixed in the 2026-07 cell/line/
 * actuals/import/outbox hardening pass. Prefer failing here over silent prod bugs.
 */
import { describe, expect, it } from "vitest";

import {
  generateImportHash,
  isBankCsvImportHash,
} from "@/lib/captain/ai/bank-csv-shared";
import { supportsBudgetApplyScope } from "@/lib/captain/budget/budget-apply-scope-shared";
import {
  applyReclassifyResultToRows,
  mergeBudgetEntries,
  mergeBudgetEntry,
} from "@/lib/captain/budget/budget-entries-merge-shared";
import { resolveApplyScopePersistClassification } from "@/lib/captain/budget/budget-entry-form-shared";
import {
  budgetMoneyFormatRoundTrips,
  formatBudgetMoneyInput,
  parseBudgetMoneyInput,
} from "@/lib/captain/budget/budget-money-input-shared";
import {
  isPermanentBudgetTransactionStatus,
  mergeCreateInputWithPatch,
  mergePatchInputs,
} from "@/lib/captain/budget/budget-outbox-coalesce-shared";
import {
  budgetForecastPageRemountKey,
  budgetSpendPageRemountKey,
} from "@/lib/captain/budget/budget-page-remount-shared";
import { BUDGET_TRANSACTION_ROLLUP_NOTES } from "@/lib/captain/budget/budget-rollup-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";
import {
  BudgetTransactionApiError,
  isBudgetOutboxConflictError,
  isRetriableBudgetTransactionError,
} from "@/lib/captain/budget/budget-transactions-client-shared";
import {
  isBudgetTransactionTempId,
  periodFromBudgetTransactionDate,
} from "@/lib/captain/budget/budget-transactions-shared";
import {
  formatNumberForGermanInput,
  parseGermanNumberInput,
} from "@/lib/captain/core/number-input-shared";

function entry(
  partial: Partial<BudgetEntryRow> & Pick<BudgetEntryRow, "id" | "month">,
): BudgetEntryRow {
  return {
    year: 2026,
    category: "Rent",
    flow: "expense",
    entryKind: "fixed",
    recurrence: "monthly",
    planned: 1000,
    actual: 0,
    variance: -1000,
    notes: null,
    ...partial,
  };
}

describe("budget CRUD regression — money parse/format", () => {
  it("does not corrupt whole-euro amounts ≥ 1000 (the 1.234 trap)", () => {
    // Naive grouping path is still dangerous:
    expect(formatNumberForGermanInput(1234)).toBe("1.234");
    expect(parseGermanNumberInput("1.234")).toBeCloseTo(1.234, 3);

    // Budget money path must round-trip:
    for (const amount of [1, 12.5, 999.99, 1000, 1234, 1234.56, 42000.5]) {
      expect(budgetMoneyFormatRoundTrips(amount)).toBe(true);
      expect(parseBudgetMoneyInput(formatBudgetMoneyInput(amount))).toBeCloseTo(
        amount,
        2,
      );
    }
  });

  it("rejects empty / invalid money strings", () => {
    expect(parseBudgetMoneyInput("")).toBeNull();
    expect(parseBudgetMoneyInput("  ")).toBeNull();
    expect(parseBudgetMoneyInput("abc")).toBeNull();
  });
});

describe("budget CRUD regression — apply-scope classification", () => {
  it("keeps income rollup bulk-fill on variable so the same grid line updates", () => {
    const rollup = entry({
      id: "rollup",
      month: 7,
      category: "Salary — Full-time",
      flow: "income",
      entryKind: "variable",
      recurrence: null,
      planned: 0,
      actual: 3000,
      notes: BUDGET_TRANSACTION_ROLLUP_NOTES,
    });
    // Form shows fixed monthly for planning UX, but persist must stay variable:
    expect(
      resolveApplyScopePersistClassification({
        entry: rollup,
        formEntryKind: "fixed",
        formRecurrence: "monthly",
      }),
    ).toEqual({ entryKind: "variable", recurrence: null });
  });

  it("allows bulk fill for variable and monthly/no-rhythm fixed only", () => {
    expect(supportsBudgetApplyScope("variable", null)).toBe(true);
    expect(supportsBudgetApplyScope("fixed", "monthly")).toBe(true);
    expect(supportsBudgetApplyScope("fixed", null)).toBe(true);
    expect(supportsBudgetApplyScope("fixed", "quarterly")).toBe(false);
    expect(supportsBudgetApplyScope("one_time", null)).toBe(false);
  });
});

describe("budget CRUD regression — partial reclassify state", () => {
  it("does not drop out-of-scope months when merging reclassify results", () => {
    const jan = entry({
      id: "jan",
      month: 1,
      entryKind: "variable",
      recurrence: null,
      planned: 900,
    });
    const jul = entry({
      id: "jul",
      month: 7,
      entryKind: "variable",
      recurrence: null,
      planned: 1000,
    });
    const julFixed = entry({
      id: "jul-f",
      month: 7,
      entryKind: "fixed",
      recurrence: "monthly",
      planned: 1000,
    });

    const next = applyReclassifyResultToRows(
      [jan, jul],
      {
        key: "expense:variable:once:Rent",
        category: "Rent",
        flow: "expense",
        entryKind: "variable",
        recurrence: null,
      },
      2026,
      [julFixed],
    );

    expect(next.find((r) => r.id === "jan")?.entryKind).toBe("variable");
    expect(next.find((r) => r.id === "jul")).toBeUndefined();
    expect(next.find((r) => r.id === "jul-f")?.entryKind).toBe("fixed");
  });

  it("mergeBudgetEntry upserts by id without losing siblings", () => {
    const a = entry({ id: "a", month: 1, planned: 10 });
    const b = entry({ id: "b", month: 2, planned: 20 });
    const merged = mergeBudgetEntries([a, b], [{ ...a, planned: 11 }]);
    expect(merged).toHaveLength(2);
    expect(merged.find((r) => r.id === "a")?.planned).toBe(11);
    expect(mergeBudgetEntry([a], { ...a, planned: 12 })[0]?.planned).toBe(12);
  });
});

describe("budget CRUD regression — remount keys", () => {
  it("does not encode row counts (bulk insert remount race)", () => {
    expect(budgetForecastPageRemountKey(2026)).toBe("2026:all");
    expect(budgetSpendPageRemountKey(2026, 7)).toBe("2026:7:all");
    expect(
      budgetSpendPageRemountKey(
        2026,
        "all",
        "all",
        "550e8400-e29b-41d4-a716-446655440000",
      ),
    ).toBe("2026:all:all:550e8400-e29b-41d4-a716-446655440000");
    expect(budgetForecastPageRemountKey(2026, "me")).toBe("2026:me");
    // Guards against reintroducing `${rows.length}:${year}` style keys:
    expect(budgetForecastPageRemountKey(2026)).not.toMatch(/^\d+$/);
    expect(budgetSpendPageRemountKey(2026, 7).split(":")).toHaveLength(3);
  });
});

describe("budget CRUD regression — period move drops from month inbox", () => {
  it("detects when a transaction left the viewed month", () => {
    const period = periodFromBudgetTransactionDate("2026-08-15");
    expect(period).toEqual({ year: 2026, month: 8 });
    expect(period?.year === 2026 && period?.month === 7).toBe(false);
  });
});

describe("budget CRUD regression — outbox temp-id coalescing", () => {
  it("folds offline edits into pending create payloads", () => {
    const create = {
      date: "2026-07-01",
      payee: "REWE",
      amount: 40,
      flow: "expense" as const,
      category: "Groceries",
      accountId: "acct-1",
    };
    const merged = mergeCreateInputWithPatch(create, {
      amount: 55,
      category: "Restaurants",
    });
    expect(merged.amount).toBe(55);
    expect(merged.category).toBe("Restaurants");
    expect(merged.payee).toBe("REWE");
  });

  it("merges sequential patches so later fields win", () => {
    expect(
      mergePatchInputs({ amount: 10, payee: "A" }, { amount: 20 }),
    ).toEqual({ amount: 20, payee: "A" });
  });

  it("classifies temp ids and permanent error statuses", () => {
    expect(isBudgetTransactionTempId("temp-abc")).toBe(true);
    expect(
      isBudgetTransactionTempId("550e8400-e29b-41d4-a716-446655440000"),
    ).toBe(false);
    expect(isPermanentBudgetTransactionStatus(400)).toBe(true);
    expect(isPermanentBudgetTransactionStatus(503)).toBe(false);
    expect(
      isBudgetOutboxConflictError(new BudgetTransactionApiError("bad", 400)),
    ).toBe(true);
    expect(
      isRetriableBudgetTransactionError(
        new BudgetTransactionApiError("server", 503),
      ),
    ).toBe(true);
  });
});

describe("budget CRUD regression — bank CSV import hash", () => {
  it("tags bank imports so replace can remove orphans safely", () => {
    const hash = generateImportHash({
      date: "2026-07-06",
      amount: 12.5,
      description: "REWE",
      flow: "expense",
    });
    expect(isBankCsvImportHash(hash)).toBe(true);
    expect(isBankCsvImportHash(null)).toBe(false);
    expect(isBankCsvImportHash("manual")).toBe(false);
  });
});

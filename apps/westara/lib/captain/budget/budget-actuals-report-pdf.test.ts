import { describe, expect, it } from "vitest";

import {
  type BudgetActualsReportPdfLabels,
  buildBudgetActualsReportPdf,
  hasBudgetActualsPdfSignal,
  rankBudgetActualsCategoriesForPdf,
  summarizeBudgetActualsForPdf,
} from "@/lib/captain/budget/budget-actuals-report-pdf";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";

const labels: BudgetActualsReportPdfLabels = {
  brand: "Household report",
  confidential: "Confidential",
  personalData: "Personal data",
  generatedTemplate: "Generated {date}",
  footer: "Private · westara.io",
  footerSecondary: "For personal use only",
  pageOf: "Page {page} of {total}",
  showingOf: "Showing {shown} of {total}",
  truncatedCsvHint: "Full list in the app",
  refTemplate: "Ref {ref}",
  title: "Actual spending",
  heroLabel: "Left for you",
  income: "Came in",
  expenses: "Went out",
  planUsed: "Plan used",
  categories: "Categories",
  topExpensesTitle: "Top spending",
  detailTitle: "Categories",
  planVsActualTitle: "Plan vs actual",
  incomePlanned: "Income plan",
  expensePlanned: "Expense plan",
  netPlanned: "Net plan",
  colCategory: "Category",
  colFlow: "Flow",
  colPlanned: "Planned",
  colActual: "Actual",
  colVariance: "Δ",
  colShare: "of actual",
  flowIncome: "Income",
  flowExpense: "Expense",
};

function sampleRow(overrides: Partial<BudgetEntryRow> = {}): BudgetEntryRow {
  return {
    id: "row-1",
    year: 2026,
    month: 3,
    category: "Groceries",
    flow: "expense",
    entryKind: "variable",
    recurrence: "monthly",
    planned: 400,
    actual: 450,
    variance: 50,
    notes: null,
    ...overrides,
  };
}

describe("summarizeBudgetActualsForPdf", () => {
  it("rolls up month cash flow", () => {
    const rows = [
      sampleRow({
        id: "inc",
        category: "Salary — Full-time",
        flow: "income",
        planned: 4000,
        actual: 4000,
        variance: 0,
      }),
      sampleRow(),
    ];
    const summary = summarizeBudgetActualsForPdf(rows, {
      year: 2026,
      month: 3,
    });
    expect(summary.incomeActual).toBe(4000);
    expect(summary.expenseActual).toBe(450);
    expect(summary.netActual).toBe(3550);
    expect(summary.hasActuals).toBe(true);
  });
});

describe("rankBudgetActualsCategoriesForPdf", () => {
  it("orders by actual magnitude", () => {
    const rows = [
      sampleRow({ id: "a", category: "A", actual: 100, planned: 100 }),
      sampleRow({ id: "b", category: "B", actual: 300, planned: 200 }),
      sampleRow({ id: "c", category: "C", actual: 200, planned: 200 }),
    ];
    const ranked = rankBudgetActualsCategoriesForPdf(
      rows,
      { year: 2026, month: 3 },
      2,
    );
    expect(ranked.rows.map((r) => r.category)).toEqual(["B", "C"]);
    expect(ranked.truncated).toBe(true);
  });
});

describe("hasBudgetActualsPdfSignal", () => {
  it("detects empty vs present periods", () => {
    expect(hasBudgetActualsPdfSignal([], { year: 2026, month: 3 })).toBe(false);
    expect(
      hasBudgetActualsPdfSignal([sampleRow()], { year: 2026, month: 3 }),
    ).toBe(true);
    expect(
      hasBudgetActualsPdfSignal([sampleRow()], { year: 2026, month: 4 }),
    ).toBe(false);
  });
});

describe("buildBudgetActualsReportPdf", () => {
  it("builds a PDF for a month", async () => {
    const result = await buildBudgetActualsReportPdf({
      rows: [
        sampleRow({
          id: "inc",
          category: "Salary — Full-time",
          flow: "income",
          planned: 4000,
          actual: 4000,
        }),
        sampleRow(),
      ],
      period: { year: 2026, month: 3 },
      categoryLabels: {
        "Salary — Full-time": "Salary",
        Groceries: "Groceries",
      },
      locale: "en",
      labels,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.build.filename).toMatch(/^budget-actuals-2026-03-/);
    const header = new Uint8Array(
      await result.build.blob.slice(0, 5).arrayBuffer(),
    );
    expect(String.fromCharCode(...header)).toBe("%PDF-");
    expect(result.meta.kind).toBe("budget_actuals");
  });

  it("rejects empty periods", async () => {
    const result = await buildBudgetActualsReportPdf({
      rows: [],
      period: { year: 2026, month: null },
      categoryLabels: {},
      locale: "en",
      labels,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("empty_rows");
  });
});

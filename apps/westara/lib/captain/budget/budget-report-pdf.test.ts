import { describe, expect, it } from "vitest";

import {
  type BudgetReportPdfLabels,
  buildBudgetReportPdf,
  hasBudgetPlanPdfSignal,
  rankBudgetLinesForPdf,
  summarizeBudgetYearForPdf,
  topExpenseCategoriesForPdf,
  truncateBudgetPdfCategoryLabel,
} from "@/lib/captain/budget/budget-report-pdf";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";

const labels: BudgetReportPdfLabels = {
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
  title: "Budget plan",
  heroLabel: "Left for the year",
  income: "Income",
  expenses: "Expenses",
  planLines: "Plan lines",
  monthsPlanned: "Months planned",
  compositionTitle: "Expense mix",
  fixedBills: "Fixed",
  flexibleSpending: "Flexible",
  oneOff: "One-off",
  topExpensesTitle: "Top expenses",
  monthlyTitle: "Monthly cash flow",
  detailTitle: "Plan lines",
  actualsTitle: "Logged actuals",
  incomeActual: "Income actual",
  expenseActual: "Expense actual",
  netActual: "Net actual",
  colMonth: "Month",
  colIncome: "Income",
  colExpenses: "Expenses",
  colNet: "Net",
  colCategory: "Category",
  colKind: "Kind",
  colFlow: "Flow",
  colAnnual: "Annual",
  flowIncome: "Income",
  flowExpense: "Expense",
  kindFixed: "Fixed",
  kindVariable: "Flexible",
  kindOneTime: "One-off",
};

function sampleRow(overrides: Partial<BudgetEntryRow> = {}): BudgetEntryRow {
  return {
    id: "row-1",
    year: 2026,
    month: 1,
    category: "Rent",
    flow: "expense",
    entryKind: "fixed",
    recurrence: "monthly",
    planned: 1200,
    actual: 0,
    variance: -1200,
    notes: null,
    ...overrides,
  };
}

describe("summarizeBudgetYearForPdf", () => {
  it("rolls up income, expense, net, and composition", () => {
    const rows = [
      sampleRow({
        id: "inc",
        category: "Salary — Full-time",
        flow: "income",
        planned: 4000,
        actual: 4000,
        variance: 0,
      }),
      sampleRow({ id: "rent", planned: 1200 }),
      sampleRow({
        id: "food",
        category: "Groceries",
        entryKind: "variable",
        planned: 400,
        actual: 450,
        variance: 50,
      }),
      sampleRow({
        id: "gift",
        category: "Gifts",
        entryKind: "one_time",
        recurrence: null,
        planned: 100,
      }),
    ];
    const summary = summarizeBudgetYearForPdf(rows, 2026);
    expect(summary.incomePlanned).toBe(4000);
    expect(summary.expensePlanned).toBe(1700);
    expect(summary.netPlanned).toBe(2300);
    expect(summary.lineCount).toBe(4);
    expect(summary.fixedExpense).toBe(1200);
    expect(summary.variableExpense).toBe(400);
    expect(summary.oneTimeExpense).toBe(100);
    expect(summary.hasActuals).toBe(true);
    expect(summary.incomeActual).toBe(4000);
    expect(summary.expenseActual).toBe(450);
  });
});

describe("rankBudgetLinesForPdf", () => {
  it("orders by annual planned and truncates", () => {
    const rows = [
      sampleRow({ id: "a", category: "A", planned: 100 }),
      sampleRow({ id: "b", category: "B", planned: 300 }),
      sampleRow({ id: "c", category: "C", planned: 200 }),
    ];
    const ranked = rankBudgetLinesForPdf(rows, 2026, 2);
    expect(ranked.lines.map((l) => l.category)).toEqual(["B", "C"]);
    expect(ranked.truncated).toBe(true);
    expect(ranked.total).toBe(3);
  });
});

describe("topExpenseCategoriesForPdf", () => {
  it("returns largest expenses only", () => {
    const rows = [
      sampleRow({
        id: "inc",
        category: "Salary — Full-time",
        flow: "income",
        planned: 5000,
      }),
      sampleRow({ id: "rent", planned: 1200 }),
      sampleRow({
        id: "food",
        category: "Groceries",
        entryKind: "variable",
        planned: 400,
      }),
    ];
    const top = topExpenseCategoriesForPdf(rows, 2026, 1);
    expect(top).toHaveLength(1);
    expect(top[0]?.category).toBe("Rent");
  });
});

describe("hasBudgetPlanPdfSignal", () => {
  it("is false without planned amounts", () => {
    expect(hasBudgetPlanPdfSignal([], 2026)).toBe(false);
    expect(
      hasBudgetPlanPdfSignal(
        [sampleRow({ planned: 0, actual: 100, variance: 100 })],
        2026,
      ),
    ).toBe(false);
  });

  it("is true when plan lines exist", () => {
    expect(hasBudgetPlanPdfSignal([sampleRow()], 2026)).toBe(true);
  });
});

describe("truncateBudgetPdfCategoryLabel", () => {
  it("keeps short labels and truncates long ones with ASCII ellipsis", () => {
    expect(truncateBudgetPdfCategoryLabel("Rent")).toBe("Rent");
    const long =
      "Sehr langer Kategorie-Name der im PDF abgeschnitten werden muss";
    const out = truncateBudgetPdfCategoryLabel(long, 28);
    expect(out.length).toBe(28);
    expect(out.endsWith("...")).toBe(true);
  });
});

describe("buildBudgetReportPdf", () => {
  it("builds a PDF for a year plan", async () => {
    const result = await buildBudgetReportPdf({
      rows: [
        sampleRow({
          id: "inc",
          category: "Salary — Full-time",
          flow: "income",
          planned: 4000,
        }),
        sampleRow({ id: "rent", planned: 1200 }),
      ],
      year: 2026,
      categoryLabels: {
        "Salary — Full-time": "Salary",
        Rent: "Rent",
      },
      locale: "en",
      labels,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.build.filename).toMatch(/^budget-plan-2026-/);
    expect(result.build.byteLength).toBeGreaterThan(500);
    const header = new Uint8Array(
      await result.build.blob.slice(0, 5).arrayBuffer(),
    );
    expect(String.fromCharCode(...header)).toBe("%PDF-");
    expect(result.meta.kind).toBe("budget");
  });

  it("rejects empty plans", async () => {
    const result = await buildBudgetReportPdf({
      rows: [],
      year: 2026,
      categoryLabels: {},
      locale: "en",
      labels,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("empty_rows");
  });
});

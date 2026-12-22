import { describe, expect, it } from "vitest";

import { budgetActualsPdfLabelsFromCopy } from "@/lib/captain/budget/budget-actuals-pdf-labels-shared";

const actualsPdf = {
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
  truncatedCsvHint: "Full list in the app",
};

const pdf = {
  brand: "Household report",
  confidential: "Confidential",
  personalData: "Personal data",
  generatedTemplate: "Generated {date}",
  footer: "Private · westara.io",
  footerSecondary: "For personal use only",
  pageOf: "Page {page} of {total}",
  showingOf: "Showing {shown} of {total}",
  truncatedCsvHint: "unused chrome hint",
  refTemplate: "Ref {ref}",
};

describe("budgetActualsPdfLabelsFromCopy", () => {
  it("takes the truncated hint from Actuals copy, not forecast chrome", () => {
    const labels = budgetActualsPdfLabelsFromCopy(actualsPdf, pdf);
    expect(labels.truncatedCsvHint).toBe("Full list in the app");
    expect(labels.title).toBe("Actual spending");
    expect(labels.brand).toBe("Household report");
  });
});

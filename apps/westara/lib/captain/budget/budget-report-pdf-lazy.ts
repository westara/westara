/** Dynamic import lives here (not in client components) for React Compiler. */
export async function loadBudgetReportPdf() {
  return import("@/lib/captain/budget/budget-report-pdf");
}

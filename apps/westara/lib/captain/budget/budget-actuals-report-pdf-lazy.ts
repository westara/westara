/** Dynamic import lives here (not in client components) for React Compiler. */
export async function loadBudgetActualsReportPdf() {
  return import("@/lib/captain/budget/budget-actuals-report-pdf");
}

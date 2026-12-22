/** Dynamic import lives here (not in client components) for React Compiler. */
export async function loadDividendsReportPdf() {
  return import("@/lib/captain/reports/dividends-report-pdf");
}

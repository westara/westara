/** Dynamic import lives here (not in client components) for React Compiler. */
export async function loadClosedReportPdf() {
  return import("@/lib/captain/reports/closed-report-pdf");
}

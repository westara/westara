/** Dynamic import lives here (not in client components) for React Compiler. */
export async function loadAccountsReportPdf() {
  return import("@/lib/captain/accounts/accounts-report-pdf");
}

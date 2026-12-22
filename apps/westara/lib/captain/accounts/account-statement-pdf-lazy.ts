/** Dynamic import lives here (not in client components) for React Compiler. */
export async function loadAccountStatementPdf() {
  return import("@/lib/captain/accounts/account-statement-pdf");
}

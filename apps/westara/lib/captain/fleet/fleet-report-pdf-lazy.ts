/** Dynamic import lives here (not in client components) for React Compiler. */
export async function loadFleetReportPdf() {
  return import("@/lib/captain/fleet/fleet-report-pdf");
}

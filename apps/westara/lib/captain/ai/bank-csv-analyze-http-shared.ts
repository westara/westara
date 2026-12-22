/** HTTP outcome for `/api/analyze-csv` that must not drop the parsed rows. */
export function bankCsvAnalyzeKeepsParsedRows(input: {
  status: number;
  code?: string | null;
}): boolean {
  return input.status === 429 || input.code === "RATE_LIMITED";
}

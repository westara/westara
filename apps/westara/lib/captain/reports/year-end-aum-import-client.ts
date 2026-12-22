/** Client-side year-end AUM import commit — shared by wizard and reports panel. */

import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import type {
  YearEndAumImportConflictPolicy,
  YearEndAumImportResult,
  YearEndAumImportRow,
  YearEndAumRowOverrides,
} from "@/lib/captain/reports/year-end-aum-import-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

export type YearEndAumImportCommitInput = {
  conflictPolicy: YearEndAumImportConflictPolicy;
  rows: YearEndAumImportRow[];
  rowOverrides?: YearEndAumRowOverrides;
};

export async function postYearEndAumImportCommit(
  input: YearEndAumImportCommitInput,
): Promise<YearEndAumImportResult> {
  const data = await captainFetchJson<{
    ok?: boolean;
    result?: YearEndAumImportResult;
  }>(withHouseholdPersonQuery("/api/reports/year-end-aum/import/commit"), {
    method: "POST",
    body: JSON.stringify({
      conflictPolicy: input.conflictPolicy,
      rows: input.rows,
      rowOverrides:
        input.rowOverrides && Object.keys(input.rowOverrides).length > 0
          ? input.rowOverrides
          : undefined,
    }),
  });
  if (!data.result) {
    throw new Error("Year-end AUM import failed");
  }
  return data.result;
}

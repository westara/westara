import "server-only";

import {
  getYearEndAumReport,
  upsertYearEndAumEntry,
} from "@/lib/captain/reports/aum-report";
import {
  buildImportCommitRows,
  summarizeImportResult,
  type YearEndAumImportCommitRow,
  type YearEndAumImportConflictPolicy,
  type YearEndAumImportPreview,
  type YearEndAumImportResult,
  type YearEndAumImportRow,
  type YearEndAumRowOverrides,
} from "@/lib/captain/reports/year-end-aum-import-shared";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export async function commitYearEndAumImport(
  actorUserId: string,
  input: {
    rows: YearEndAumImportRow[];
    conflictPolicy: YearEndAumImportConflictPolicy;
    rowOverrides?: YearEndAumRowOverrides;
    personFilter?: HouseholdPersonFilter;
  },
): Promise<{
  result: YearEndAumImportResult;
  preview: YearEndAumImportPreview;
  commitRows: YearEndAumImportCommitRow[];
}> {
  const personFilter = input.personFilter ?? { kind: "all" };
  const report = await getYearEndAumReport(actorUserId, personFilter);
  const existingYears = new Set(report.rows.map((row) => row.year));
  const commitRows = buildImportCommitRows(
    input.rows,
    existingYears,
    input.conflictPolicy,
    input.rowOverrides,
  );

  for (const row of commitRows) {
    if (row.action === "skip") continue;
    await upsertYearEndAumEntry(
      actorUserId,
      {
        year: row.year,
        asOfDate: row.asOfDate,
        totalAum: row.totalAum,
        stocksEur: row.stocksEur,
        btcEur: row.btcEur,
        cashEur: row.cashEur,
        taxRefundEur: row.taxRefundEur,
        btcWeightPct:
          row.totalAum > 0 && row.btcEur != null
            ? (row.btcEur / row.totalAum) * 100
            : null,
        notes: null,
      },
      personFilter,
    );
  }

  const result = summarizeImportResult(commitRows, existingYears);

  return {
    result,
    preview: { rows: input.rows, sheetName: null, errors: [] },
    commitRows,
  };
}

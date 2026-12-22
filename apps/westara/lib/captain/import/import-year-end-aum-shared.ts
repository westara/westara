/** Client-safe year-end AUM bundle for the main import wizard preview. */

import type { ImportGateReason } from "@/lib/captain/import/import-copy-loader";
import {
  summarizeYearEndImportPreview,
  type YearEndAumImportPreview,
  type YearEndAumImportPreviewSummary,
  type YearEndAumImportRow,
} from "@/lib/captain/reports/year-end-aum-import-shared";

export type ImportYearEndAumBundle = {
  preview: YearEndAumImportPreview;
  existingYears: number[];
  summary: YearEndAumImportPreviewSummary;
};

/**
 * Workbook preview may show parsed year-end rows, but the years already stored
 * are the year-end report. Free (no reports) gets an empty list and a summary
 * that does not mark those rows as updates.
 */
export function yearEndAumExistingForPlan(input: {
  rows: readonly YearEndAumImportRow[];
  existingYears: readonly number[];
  canViewReports: boolean;
}): {
  existingYears: number[];
  summary: YearEndAumImportPreviewSummary;
} {
  const existingYears = input.canViewReports ? [...input.existingYears] : [];
  return {
    existingYears,
    summary: summarizeYearEndImportPreview(
      [...input.rows],
      new Set(existingYears),
    ),
  };
}

export function hasImportableYearEndRows(
  bundle: ImportYearEndAumBundle | null | undefined,
): bundle is ImportYearEndAumBundle {
  return (bundle?.preview.rows.length ?? 0) > 0;
}

/**
 * Workbook tabs may have nothing left to import (all duplicates) while year-end
 * AUM is still opted in with rows. Allow inspect/confirm when the only
 * blocker is "no tabs / no importable rows".
 */
const YEAR_END_RELAXABLE_GATE_KEYS = new Set<ImportGateReason["key"]>([
  "selectAtLeastOneTab",
  "noImportableRows",
  "noImportableRowsPickTab",
]);

export function relaxImportGateForYearEnd(
  gate: { ok: boolean; reason?: ImportGateReason },
  yearEndReady: boolean,
): { ok: boolean; reason?: ImportGateReason } {
  if (gate.ok || !yearEndReady) return gate;
  if (gate.reason && YEAR_END_RELAXABLE_GATE_KEYS.has(gate.reason.key)) {
    return { ok: true };
  }
  return gate;
}

/**
 * Duplicate activity is a dead end only when year-end AUM is not part of the
 * commit. Opted-in snapshots still need Continue and the confirm step.
 */
export function importWizardBlockedByDuplicates(input: {
  alreadyInLogbookCount: number;
  yearEndReady: boolean;
}): boolean {
  return input.alreadyInLogbookCount > 0 && !input.yearEndReady;
}

/** Zero new trades disable commit unless year-end snapshots are opted in. */
export function importCommitBlockedByEmptyActivity(input: {
  newTradeCount: number | null;
  yearEndReady: boolean;
}): boolean {
  return input.newTradeCount === 0 && !input.yearEndReady;
}

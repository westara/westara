/** Budget, AUM and momentum sheet parsers. */

import type {
  ImportValidationError,
  ParsedAumSnapshot,
  ParsedBudgetEntry,
  ParsedMomentumSignal,
} from "@/lib/captain/core/types";
import { mapImportAssetClass } from "@/lib/captain/import/import-instruments-shared";
import { parseNumber } from "@/lib/captain/import/import-parse-shared";
import {
  COL,
  isEmptyRow,
  pick,
  scoreToSignal,
  str,
} from "@/lib/captain/import/import-parser-columns";
import { parseExcelDate } from "@/lib/captain/import/import-parser-shared";

// ─── Sheet aliases (workbook tabs + common variants) ──────────────────────

export function parseBudgetSheet(
  rows: Record<string, unknown>[],
  errors: ImportValidationError[],
  tab: string,
): ParsedBudgetEntry[] {
  const out: ParsedBudgetEntry[] = [];
  rows.forEach((row, idx) => {
    if (isEmptyRow(row)) return;
    const rowNum = idx + 2;
    const year = parseNumber(pick(row, COL.year));
    const month = parseNumber(pick(row, COL.month));
    const category = str(pick(row, COL.category));

    if (year == null || month == null || !category) {
      errors.push({
        tab,
        row: rowNum,
        message: "Budget row missing Year, Month, or Category",
      });
      return;
    }
    if (month < 1 || month > 12) {
      errors.push({
        tab,
        row: rowNum,
        field: "Month",
        message: "Month must be 1–12",
      });
      return;
    }

    out.push({
      year: Math.round(year),
      month: Math.round(month),
      category,
      planned: parseNumber(pick(row, COL.planned)) ?? 0,
      actual: parseNumber(pick(row, COL.actual)) ?? 0,
      notes: str(pick(row, COL.notes)),
      row: rowNum,
    });
  });
  return out;
}

export function parseAumSheet(
  rows: Record<string, unknown>[],
  errors: ImportValidationError[],
  tab: string,
): ParsedAumSnapshot[] {
  const out: ParsedAumSnapshot[] = [];
  rows.forEach((row, idx) => {
    if (isEmptyRow(row)) return;
    const rowNum = idx + 2;
    const snapshotDate =
      parseExcelDate(pick(row, COL.date)) ??
      parseExcelDate(pick(row, ["Snapshot Date", "snapshot_date"]));
    const totalAum = parseNumber(pick(row, COL.totalAum));

    if (!snapshotDate || totalAum == null) {
      errors.push({
        tab,
        row: rowNum,
        message: "AUM row missing Date or Total AUM",
      });
      return;
    }

    out.push({
      snapshotDate,
      totalAum,
      dayChange: parseNumber(pick(row, COL.dayChange)),
      dayChangePct: parseNumber(pick(row, COL.dayChangePct)),
      btcWeight: parseNumber(pick(row, COL.btcWeight)),
      row: rowNum,
    });
  });
  return out;
}

export function parseMomentumSheet(
  rows: Record<string, unknown>[],
  errors: ImportValidationError[],
  tab: string,
): ParsedMomentumSignal[] {
  const out: ParsedMomentumSignal[] = [];
  rows.forEach((row, idx) => {
    if (isEmptyRow(row)) return;
    const rowNum = idx + 2;
    const symbol = str(pick(row, COL.symbol));
    const compositeScore = parseNumber(pick(row, COL.score));
    if (!symbol || compositeScore == null) {
      errors.push({
        tab,
        row: rowNum,
        message: "Momentum row missing Symbol or Score",
      });
      return;
    }
    out.push({
      symbol: symbol.toUpperCase(),
      assetClass: mapImportAssetClass(str(pick(row, COL.assetClass)), symbol),
      rsi14: parseNumber(pick(row, COL.rsi)),
      macd: parseNumber(pick(row, COL.macd)),
      macdSignal: parseNumber(pick(row, COL.macdSignal)),
      macdHistogram: parseNumber(pick(row, COL.macdHistogram)),
      strength52w: parseNumber(pick(row, COL.strength52w)),
      compositeScore,
      signal: scoreToSignal(compositeScore),
      row: rowNum,
    });
  });
  return out;
}

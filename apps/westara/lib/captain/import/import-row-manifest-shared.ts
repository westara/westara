/** Row-manifest counts. Preview reads these directly; this file imports neither parent. */

import type {
  ImportRowManifestBySheet,
  ImportRowManifestEntry,
  ImportRowManifestStats,
  ImportSheetKey,
} from "@/lib/captain/core/types";
import { SHEET_SPECS } from "@/lib/captain/import/import-sheet-specs-shared";

function emptyStats(): ImportRowManifestStats {
  return { clean: 0, info: 0, suspicious: 0, skipped: 0, importing: 0 };
}

function statsFromEntries(
  entries: ImportRowManifestEntry[],
): ImportRowManifestStats {
  const stats = emptyStats();
  for (const entry of entries) {
    switch (entry.status) {
      case "clean":
        stats.clean += 1;
        break;
      case "info":
        stats.info += 1;
        break;
      case "suspicious":
        stats.suspicious += 1;
        break;
      case "skipped":
        stats.skipped += 1;
        break;
    }
    if (entry.willImport) stats.importing += 1;
  }
  return stats;
}

export function summarizeRowManifest(
  entries: ImportRowManifestEntry[],
  selectedSheets: ImportSheetKey[],
): {
  stats: ImportRowManifestStats;
  bySheet: ImportRowManifestBySheet[];
} {
  const selected = new Set(selectedSheets);
  const filtered = entries.filter((e) => selected.has(e.sheet));
  const stats = statsFromEntries(filtered);

  const bySheet = SHEET_SPECS.map((spec) => {
    const sheet = spec.key as ImportSheetKey;
    const sheetEntries = filtered.filter((e) => e.sheet === sheet);
    return {
      sheet,
      label: spec.labelKey,
      stats: statsFromEntries(sheetEntries),
    };
  }).filter(
    (row) =>
      selected.has(row.sheet) && row.stats.importing + row.stats.skipped > 0,
  );

  return { stats, bySheet };
}

export function filterRowManifest(
  manifest: ImportRowManifestEntry[],
  selectedSheets: ImportSheetKey[],
): ImportRowManifestEntry[] {
  const selected = new Set(selectedSheets);
  return manifest.filter((entry) => selected.has(entry.sheet));
}

export function countsFromManifest(manifest: ImportRowManifestEntry[]) {
  const importing = manifest.filter((entry) => entry.willImport);
  return {
    accounts: importing.filter((entry) => entry.sheet === "accounts").length,
    holdings: importing.filter((entry) => entry.sheet === "holdings").length,
    transactions: importing.filter((entry) => entry.sheet === "transactions")
      .length,
    closedPositions: importing.filter((entry) => entry.sheet === "closed")
      .length,
    dividends: importing.filter((entry) => entry.sheet === "dividends").length,
    budgetEntries: importing.filter((entry) => entry.sheet === "budget").length,
    aumSnapshots: importing.filter((entry) => entry.sheet === "aum").length,
    momentumSignals: importing.filter((entry) => entry.sheet === "momentum")
      .length,
  };
}

export function importableRowCount(preview: {
  rowManifest?: ImportRowManifestEntry[];
  accounts: number;
  holdings: number;
  transactions: number;
  closedPositions: number;
  dividends: number;
  budgetEntries: number;
  aumSnapshots: number;
  momentumSignals: number;
}): number {
  if (preview.rowManifest) {
    return preview.rowManifest.filter((entry) => entry.willImport).length;
  }
  return (
    preview.accounts +
    preview.holdings +
    preview.transactions +
    preview.closedPositions +
    preview.dividends +
    preview.budgetEntries +
    preview.aumSnapshots +
    preview.momentumSignals
  );
}

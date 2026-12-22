/**
 * GDPR export view of `import_jobs`.
 * Status and numeric counts only. No row manifest, cell text, warnings, or names.
 */

const PREVIEW_COUNT_KEYS = [
  "accounts",
  "holdings",
  "transactions",
  "closedPositions",
  "dividends",
  "budgetEntries",
  "aumSnapshots",
  "momentumSignals",
] as const;

export type ExportedImportJob = {
  id: string;
  filename: string;
  status: string;
  rowsTotal: number | null;
  rowsImported: number | null;
  startedAt: Date | null;
  completedAt: Date | null;
  counts: Record<string, number>;
};

function takeNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function countsFromPayload(errors: unknown): Record<string, number> {
  if (!errors || typeof errors !== "object" || Array.isArray(errors)) {
    return {};
  }
  const payload = errors as {
    preview?: Record<string, unknown>;
    persist?: { counts?: Record<string, unknown> };
  };
  const counts: Record<string, number> = {};
  const persisted = payload.persist?.counts;
  if (persisted && typeof persisted === "object") {
    for (const [key, value] of Object.entries(persisted)) {
      const number = takeNumber(value);
      if (number != null) counts[key] = number;
    }
  }
  const preview = payload.preview;
  if (preview && typeof preview === "object") {
    for (const key of PREVIEW_COUNT_KEYS) {
      if (counts[key] != null) continue;
      const number = takeNumber(preview[key]);
      if (number != null) counts[key] = number;
    }
    const summary = preview.summary;
    if (summary && typeof summary === "object") {
      const record = summary as Record<string, unknown>;
      const blocking = takeNumber(record.blocking);
      const warnings = takeNumber(record.warnings);
      const info = takeNumber(record.info);
      if (blocking != null) counts.summaryBlocking = blocking;
      if (warnings != null) counts.summaryWarnings = warnings;
      if (info != null) counts.summaryInfo = info;
    }
  }
  return counts;
}

export function toExportedImportJob(row: {
  id: string;
  filename: string;
  status: string;
  rowsTotal: number | null;
  rowsImported: number | null;
  startedAt: Date | null;
  completedAt: Date | null;
  errors: unknown;
}): ExportedImportJob {
  return {
    id: row.id,
    filename: row.filename,
    status: row.status,
    rowsTotal: row.rowsTotal,
    rowsImported: row.rowsImported,
    startedAt: row.startedAt,
    completedAt: row.completedAt,
    counts: countsFromPayload(row.errors),
  };
}

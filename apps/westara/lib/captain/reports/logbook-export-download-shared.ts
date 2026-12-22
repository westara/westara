/**
 * Client-safe download helpers for logbook multi-format export (CSV + JSON).
 */

import { logbookRowsToCsv } from "@/lib/captain/core/csv-export";
import {
  buildLogbookExportDocument,
  buildLogbookExportFilename,
  type LogbookExportFormat,
  type LogbookExportScope,
} from "@/lib/captain/reports/logbook-export-shared";
import type { LogbookRow } from "@/lib/captain/reports/logbook-shared";

function triggerDownload(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function downloadLogbookExport(input: {
  rows: LogbookRow[];
  scope: LogbookExportScope;
  format: LogbookExportFormat;
  baseCurrency?: string;
}): void {
  const filename = buildLogbookExportFilename(input.scope, input.format);

  if (input.format === "csv") {
    const csv = logbookRowsToCsv(input.rows);
    triggerDownload(
      filename,
      new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8;" }),
    );
    return;
  }

  // json (default for non-csv)
  const document = buildLogbookExportDocument({
    rows: input.rows,
    scope: input.scope,
    baseCurrency: input.baseCurrency,
  });
  const json = `${JSON.stringify(document, null, 2)}\n`;
  triggerDownload(
    filename,
    new Blob([json], { type: "application/json;charset=utf-8;" }),
  );
}

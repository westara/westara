/** Client-safe fetch helper for paginated logbook transaction lists. */

import {
  logbookExportPageSize,
  shouldContinueLogbookExport,
} from "@/lib/captain/reports/logbook-export-shared";
import type {
  LogbookListResult,
  LogbookRow,
} from "@/lib/captain/reports/logbook-shared";
import { buildLogbookListSearchParams } from "@/lib/captain/reports/logbook-table-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

export type LogbookListFetchInput = Parameters<
  typeof buildLogbookListSearchParams
>[0];

export async function fetchLogbookListClient(
  input: LogbookListFetchInput,
): Promise<LogbookListResult> {
  const params = buildLogbookListSearchParams(input);
  const res = await fetch(
    withHouseholdPersonQuery(`/api/logbook/transactions?${params}`),
    {
      cache: "no-store",
    },
  );
  const data = (await res.json().catch(() => null)) as
    | (LogbookListResult & { error?: string })
    | null;
  if (!res.ok || !data || "error" in data) {
    throw new Error(data?.error ?? "Could not load transactions.");
  }
  return data;
}

export type LogbookExportFetchResult = {
  rows: LogbookRow[];
  totalCount: number;
  truncated: boolean;
};

/**
 * Fetch all pages for CSV export (chronological, up to export page cap).
 * Pass empty filters for a full backup.
 */
export async function fetchLogbookRowsForExport(
  input: Omit<
    LogbookListFetchInput,
    "page" | "pageSize" | "sortBy" | "sortDir"
  >,
): Promise<LogbookExportFetchResult> {
  const pageSize = logbookExportPageSize();
  const base = {
    ...input,
    sortBy: "transactionDate" as const,
    sortDir: "asc" as const,
    pageSize,
    // Export does not need cost-basis realized P&L (heavy; not in CSV).
    enrichRealized: false as const,
  };

  const first = await fetchLogbookListClient({ ...base, page: 1 });
  const rows = [...first.rows];
  let page = 1;
  let lastPageSize = first.rows.length;

  while (
    shouldContinueLogbookExport({
      pagesFetched: page,
      rowsCollected: rows.length,
      totalCount: first.totalCount,
      lastPageSize,
      pageSize,
    })
  ) {
    page += 1;
    const next = await fetchLogbookListClient({ ...base, page });
    if (next.rows.length === 0) break;
    rows.push(...next.rows);
    lastPageSize = next.rows.length;
  }

  return {
    rows,
    totalCount: first.totalCount,
    truncated: rows.length < first.totalCount,
  };
}

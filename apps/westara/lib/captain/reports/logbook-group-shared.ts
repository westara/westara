import type {
  LogbookRow,
  LogbookSymbolTotals,
} from "@/lib/captain/reports/logbook-shared";

export const LOGBOOK_GROUP_BY_TICKER_STORAGE_KEY = "logbook-group-by-ticker";

/** True when each symbol appears in at most one contiguous run (required for grouping). */
export function areLogbookRowsContiguousBySymbol(rows: LogbookRow[]): boolean {
  if (rows.length <= 1) return true;

  const completed = new Set<string>();
  let current = rows[0].symbol;

  for (let index = 1; index < rows.length; index += 1) {
    const symbol = rows[index].symbol;
    if (symbol === current) continue;
    completed.add(current);
    current = symbol;
    if (completed.has(symbol)) return false;
  }

  return true;
}

export type LogbookGroupedSegment =
  | {
      kind: "header";
      symbol: string;
      continued: boolean;
      totals: LogbookSymbolTotals;
    }
  | { kind: "row"; row: LogbookRow }
  | {
      kind: "symbol_footer";
      symbol: string;
      totals: LogbookSymbolTotals;
      complete: boolean;
    };

export type BuildLogbookGroupedSegmentsOptions = {
  priorSymbolCounts: Map<string, number>;
};

export type BuildLogbookGroupedSegmentsResult = {
  segments: LogbookGroupedSegment[];
  nextPriorSymbolCounts: Map<string, number>;
};

export function buildLogbookGroupedSegments(
  pageRows: LogbookRow[],
  symbolTotalsBySymbol: Map<string, LogbookSymbolTotals>,
  options: BuildLogbookGroupedSegmentsOptions,
): BuildLogbookGroupedSegmentsResult {
  const segments: LogbookGroupedSegment[] = [];
  const nextPriorSymbolCounts = new Map<string, number>();

  if (pageRows.length === 0) {
    return { segments, nextPriorSymbolCounts };
  }

  let index = 0;
  while (index < pageRows.length) {
    const symbol = pageRows[index].symbol;
    const groupRows: LogbookRow[] = [];

    while (index < pageRows.length && pageRows[index].symbol === symbol) {
      groupRows.push(pageRows[index]);
      index += 1;
    }

    const totals = symbolTotalsBySymbol.get(symbol) ?? {
      symbol,
      name: groupRows[0]?.name ?? null,
      count: groupRows.length,
      totalQuantity: 0,
      totalFee: 0,
      totalTax: 0,
      totalAmountEur: 0,
      byType: [],
    };
    const priorCount = options.priorSymbolCounts.get(symbol) ?? 0;
    const continued = priorCount > 0;
    const cumulativeCount = priorCount + groupRows.length;
    const complete = cumulativeCount >= totals.count;

    segments.push({
      kind: "header",
      symbol,
      continued,
      totals,
    });

    for (const row of groupRows) {
      segments.push({ kind: "row", row });
    }

    segments.push({
      kind: "symbol_footer",
      symbol,
      totals,
      complete,
    });

    if (!complete) {
      nextPriorSymbolCounts.set(symbol, cumulativeCount);
    }
  }

  return { segments, nextPriorSymbolCounts };
}

export function buildLogbookGroupedMobileBlocks(
  pageRows: LogbookRow[],
  symbolTotalsBySymbol: Map<string, LogbookSymbolTotals>,
  options: BuildLogbookGroupedSegmentsOptions,
): Array<{
  symbol: string;
  continued: boolean;
  complete: boolean;
  totals: LogbookSymbolTotals;
  rows: LogbookRow[];
}> {
  const { segments } = buildLogbookGroupedSegments(
    pageRows,
    symbolTotalsBySymbol,
    options,
  );
  const blocks: Array<{
    symbol: string;
    continued: boolean;
    complete: boolean;
    totals: LogbookSymbolTotals;
    rows: LogbookRow[];
  }> = [];

  let current:
    | {
        symbol: string;
        continued: boolean;
        complete: boolean;
        totals: LogbookSymbolTotals;
        rows: LogbookRow[];
      }
    | undefined;

  for (const segment of segments) {
    if (segment.kind === "header") {
      current = {
        symbol: segment.symbol,
        continued: segment.continued,
        complete: false,
        totals: segment.totals,
        rows: [],
      };
      blocks.push(current);
      continue;
    }
    if (segment.kind === "row" && current) {
      current.rows.push(segment.row);
      continue;
    }
    if (segment.kind === "symbol_footer" && current) {
      current.complete = segment.complete;
    }
  }

  return blocks;
}

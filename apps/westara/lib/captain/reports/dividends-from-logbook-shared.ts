import type {
  DividendReportTotals,
  DividendRow,
  DividendSource,
  DividendTopPayer,
  DividendTotals,
  DividendYearSummary,
} from "@/lib/captain/reports/dividends-shared";

export function dividendNetEur(
  row: Pick<DividendRow, "amountEur" | "withholdingTax">,
) {
  return row.amountEur - row.withholdingTax;
}

export function dividendDedupeKey(
  row: Pick<DividendRow, "accountId" | "symbol" | "paymentDate" | "amountEur">,
): string {
  return `${row.accountId}:${row.symbol.toUpperCase()}:${row.paymentDate}:${row.amountEur.toFixed(2)}`;
}

/**
 * Prefer logbook rows when import duplicates the same payment.
 */
export function mergeDividendRows(
  logbookRows: DividendRow[],
  importRows: DividendRow[],
): DividendRow[] {
  const logbookKeys = new Set(logbookRows.map((row) => dividendDedupeKey(row)));
  const extraImport = importRows.filter(
    (row) => !logbookKeys.has(dividendDedupeKey(row)),
  );
  return [...logbookRows, ...extraImport].sort((a, b) =>
    b.paymentDate.localeCompare(a.paymentDate),
  );
}

export function mapLogbookDividendRow(input: {
  id: string;
  symbol: string;
  name: string | null;
  accountId: string;
  accountName: string;
  accountColor: string | null;
  accountType?: string | null;
  paymentDate: string;
  amount: number;
  currency: string;
  amountEur: number;
  withholdingTax: number | null;
  notes: string | null;
  resolvedName: string | null;
}): DividendRow {
  const grossEur = Math.abs(input.amountEur);
  const withholdingTax = Math.max(0, input.withholdingTax ?? 0);
  return {
    id: input.id,
    symbol: input.symbol.toUpperCase(),
    name: input.resolvedName ?? (input.name?.trim() || null),
    accountId: input.accountId,
    accountName: input.accountName,
    accountColor: input.accountColor,
    accountType: input.accountType,
    paymentDate: input.paymentDate,
    amount: input.amount,
    currency: input.currency,
    amountEur: grossEur,
    withholdingTax,
    netEur: grossEur - withholdingTax,
    notes: input.notes,
    source: "logbook" satisfies DividendSource,
  };
}

export function mapImportDividendRow(input: {
  id: string;
  symbol: string;
  accountId: string;
  accountName: string;
  accountColor: string | null;
  accountType?: string | null;
  paymentDate: string;
  amount: number;
  currency: string;
  amountEur: number;
  withholdingTax: number | null;
  notes: string | null;
  resolvedName: string | null;
}): DividendRow {
  const grossEur = Math.abs(input.amountEur);
  const withholdingTax = Math.max(0, input.withholdingTax ?? 0);
  return {
    id: input.id,
    symbol: input.symbol.toUpperCase(),
    name: input.resolvedName,
    accountId: input.accountId,
    accountName: input.accountName,
    accountColor: input.accountColor,
    accountType: input.accountType,
    paymentDate: input.paymentDate,
    amount: input.amount,
    currency: input.currency,
    amountEur: grossEur,
    withholdingTax,
    netEur: grossEur - withholdingTax,
    notes: input.notes,
    source: "import" satisfies DividendSource,
  };
}

export function computeDividendTotals(rows: DividendRow[]): DividendTotals {
  let grossEur = 0;
  let withholdingEur = 0;
  const symbols = new Set<string>();

  for (const row of rows) {
    grossEur += row.amountEur;
    withholdingEur += row.withholdingTax;
    symbols.add(row.symbol);
  }

  const netEur = grossEur - withholdingEur;

  return {
    count: rows.length,
    grossEur,
    withholdingEur,
    netEur,
    uniqueSymbols: symbols.size,
    withholdingPct: grossEur > 0 ? (withholdingEur / grossEur) * 100 : null,
  };
}

export function summarizeDividendsByYear(
  rows: DividendRow[],
): DividendYearSummary[] {
  const byYear = new Map<number, DividendRow[]>();

  for (const row of rows) {
    const year = Number(row.paymentDate.slice(0, 4));
    if (!Number.isFinite(year)) continue;
    const list = byYear.get(year) ?? [];
    list.push(row);
    byYear.set(year, list);
  }

  return [...byYear.entries()]
    .sort(([a], [b]) => b - a)
    .map(([year, yearRows]) => {
      const totals = computeDividendTotals(yearRows);
      const top = topPayerForRows(yearRows);
      return {
        year,
        count: totals.count,
        grossEur: totals.grossEur,
        withholdingEur: totals.withholdingEur,
        netEur: totals.netEur,
        topSymbol: top?.symbol ?? null,
        topSymbolNetEur: top?.netEur ?? 0,
      };
    });
}

export function topPayerForRows(rows: DividendRow[]): DividendTopPayer | null {
  const bySymbol = new Map<string, { netEur: number; count: number }>();

  for (const row of rows) {
    const existing = bySymbol.get(row.symbol) ?? { netEur: 0, count: 0 };
    existing.netEur += row.netEur;
    existing.count += 1;
    bySymbol.set(row.symbol, existing);
  }

  let best: DividendTopPayer | null = null;
  for (const [symbol, stats] of bySymbol) {
    if (
      !best ||
      stats.netEur > best.netEur ||
      (stats.netEur === best.netEur && stats.count > best.count)
    ) {
      best = { symbol, netEur: stats.netEur, count: stats.count };
    }
  }

  return best;
}

export function dividendAccounts(rows: DividendRow[]) {
  const byId = new Map<
    string,
    {
      id: string;
      name: string;
      color: string | null;
      accountType?: string | null;
      count: number;
    }
  >();

  for (const row of rows) {
    const existing = byId.get(row.accountId);
    if (existing) {
      existing.count += 1;
    } else {
      byId.set(row.accountId, {
        id: row.accountId,
        name: row.accountName,
        color: row.accountColor,
        accountType: row.accountType,
        count: 1,
      });
    }
  }

  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function buildDividendReportTotals(
  rows: DividendRow[],
  ytdYear: number,
): DividendReportTotals {
  const ytdRows = rows.filter((row) =>
    row.paymentDate.startsWith(String(ytdYear)),
  );

  return {
    allTime: computeDividendTotals(rows),
    ytdYear,
    ytd: computeDividendTotals(ytdRows),
    topPayer: topPayerForRows(ytdRows),
  };
}

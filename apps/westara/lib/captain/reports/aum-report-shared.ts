/** Client-safe year-end AUM report types and helpers. */

import { computeTreasuryBreakdown } from "@/lib/captain/bridge/treasury-shared";

export type YearEndAumEntry = {
  year: number;
  asOfDate: string;
  totalAum: number;
  stocksEur: number | null;
  btcEur: number | null;
  cashEur: number | null;
  taxRefundEur: number | null;
  btcWeightPct: number | null;
  notes: string | null;
  confirmedAt: string;
  updatedAt: string;
};

export type LivePortfolioSnapshot = {
  hasData: boolean;
  asOfDate: string;
  totalAum: number;
  stocksEur: number;
  btcEur: number;
  /** BLAKE2b XBT. Not a year-end column. Zero when the book has none. */
  xbtEur?: number;
  cashEur: number;
  btcWeightPct: number;
  /**
   * True when at least one holding was left out because a rate or a price is missing.
   * The total counts only the holdings that converted.
   */
  fxIncomplete: boolean;
  /** Holdings left out of this total because a rate or a price is missing. */
  omittedCount: number;
};

export type LiveSnapshotHolding = {
  symbol: string;
  assetClass: string;
  currency?: string | null;
  /** Host account type — credit_card → treasury debt sleeve. */
  accountType?: string | null;
  /** Portfolio-base market value. Ignored when `fxMissing` is set. */
  marketValueBase: number | null;
  /** Stored market value. Used only when this holding has a rate. */
  marketValue: number | null;
  /** Native cost. Converted with `fxRate` when `costBasisBase` is absent. */
  costBasis: number | null;
  /** Portfolio-base cost. Preferred over native cost times the rate. */
  costBasisBase?: number | null;
  /** Rate into the portfolio base. The base currency uses 1 when this is absent. */
  fxRate?: number | null;
  fxMissing: boolean;
};

function finiteAmount(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function positiveAmount(value: number | null | undefined): number | null {
  const amount = finiteAmount(value);
  if (amount == null || amount <= 0) return null;
  return amount;
}

/** Base currency is 1. A foreign holding needs a positive stored rate. */
function fxRateToBase(
  row: LiveSnapshotHolding,
  baseCurrency: string,
): number | null {
  const base = baseCurrency.trim().toUpperCase();
  const currency = (row.currency ?? "").trim().toUpperCase();
  if (currency.length === 0 || currency === base) return 1;
  return positiveAmount(row.fxRate);
}

/**
 * Base-currency cost for an unpriced holding.
 * Uses `costBasisBase`, otherwise native cost times the rate.
 * Returns null when neither figure exists — the holding stays out.
 */
function costInBase(
  row: LiveSnapshotHolding,
  baseCurrency: string,
): number | null {
  const explicit = positiveAmount(row.costBasisBase);
  if (explicit != null) return explicit;
  const native = positiveAmount(row.costBasis);
  const rate = fxRateToBase(row, baseCurrency);
  if (native == null || rate == null) return null;
  return native * rate;
}

export function emptyLivePortfolioSnapshot(
  asOfDate: string,
  fxIncomplete = false,
  omittedCount = 0,
): LivePortfolioSnapshot {
  return {
    hasData: false,
    asOfDate,
    totalAum: 0,
    stocksEur: 0,
    btcEur: 0,
    cashEur: 0,
    btcWeightPct: 0,
    fxIncomplete,
    omittedCount,
  };
}

/**
 * Year-end live book from already-converted holdings.
 * A missing rate or an unpriced foreign cost with no base figure stays out.
 * When every holding is missing, the snapshot stays empty.
 */
export function buildLivePortfolioSnapshot(input: {
  asOfDate: string;
  baseCurrency: string;
  totalMarketValueBase: number;
  holdings: readonly LiveSnapshotHolding[];
}): LivePortfolioSnapshot {
  const fxMissingCount = input.holdings.filter((row) => row.fxMissing).length;
  const everyHoldingFxMissing =
    input.holdings.length > 0 && fxMissingCount === input.holdings.length;
  const convertible = input.holdings.filter((row) => !row.fxMissing);

  let rows = convertible.map((row) => ({
    symbol: row.symbol,
    assetClass: row.assetClass,
    accountType: row.accountType,
    marketValue:
      finiteAmount(row.marketValueBase) ?? finiteAmount(row.marketValue),
    currency: row.currency,
  }));
  let totalAum = finiteAmount(input.totalMarketValueBase) ?? 0;
  let omittedCount = fxMissingCount;

  // Cost fallback only when no holding has a portfolio-base mark. A negative
  // net (card debt larger than assets) still has marketValueBase — keep it.
  const hasMarketMarks = convertible.some((row) => {
    const mark = finiteAmount(row.marketValueBase);
    // Zero means unpriced in the market book; non-zero includes card debt.
    return mark != null && mark !== 0;
  });
  if (totalAum <= 0 && !everyHoldingFxMissing && !hasMarketMarks) {
    const priced: typeof rows = [];
    for (const row of convertible) {
      const cost = costInBase(row, input.baseCurrency);
      if (cost == null) {
        omittedCount += 1;
        continue;
      }
      priced.push({
        symbol: row.symbol,
        assetClass: row.assetClass,
        accountType: row.accountType,
        marketValue: cost,
        currency: row.currency,
      });
    }
    rows = priced;
    totalAum = priced.reduce((sum, row) => sum + (row.marketValue ?? 0), 0);
  }

  const fxIncomplete = omittedCount > 0;

  // Card debt can push net AUM ≤ 0 while holdings still exist — keep the
  // snapshot so year-end still shows cash / stocks / debt sleeves.
  if (everyHoldingFxMissing || (totalAum <= 0 && rows.length === 0)) {
    return emptyLivePortfolioSnapshot(
      input.asOfDate,
      fxIncomplete,
      omittedCount,
    );
  }

  const treasury = computeTreasuryBreakdown(rows, totalAum, {
    baseCurrency: input.baseCurrency,
  });
  return {
    hasData: true,
    asOfDate: input.asOfDate,
    totalAum,
    stocksEur: treasury.equitiesValue,
    btcEur: treasury.btcValue,
    xbtEur: treasury.xbtValue,
    cashEur: treasury.cashValue,
    btcWeightPct: treasury.btcPct,
    fxIncomplete,
    omittedCount,
  };
}

export type YearEndLeftOutNote = {
  count: number;
  /** Live total exists and the current year is not saved yet. */
  onPrefill: boolean;
  /** The current year is already saved. The same count stays on that year. */
  onSavedYear: boolean;
  /** No live total, because every usable holding was left out. */
  onEmpty: boolean;
};

/** Where the year-end page says how many holdings were left out. */
export function yearEndLeftOutNote(
  snapshot: Pick<
    LivePortfolioSnapshot,
    "hasData" | "fxIncomplete" | "omittedCount"
  >,
  snapshotSaved: boolean,
): YearEndLeftOutNote {
  const count =
    snapshot.fxIncomplete && snapshot.omittedCount > 0
      ? Math.trunc(snapshot.omittedCount)
      : 0;
  const show = count > 0;
  return {
    count,
    onPrefill: show && snapshot.hasData && !snapshotSaved,
    onSavedYear: show && snapshotSaved,
    onEmpty: show && !snapshot.hasData,
  };
}

export type YearEndAumSuggestion = {
  year: number;
  asOfDate: string;
  totalAum: number;
  btcWeightPct: number | null;
  isExactDec31: boolean;
  source: "import_snapshot";
};

export type YearEndAumRow = YearEndAumEntry & {
  yoyChange: number | null;
  yoyChangePct: number | null;
  isExactDec31: boolean;
};

export type YearEndAumSummary = {
  latestYear: number | null;
  latestAum: number | null;
  allTimeGrowthEur: number | null;
  allTimeGrowthPct: number | null;
  bestYear: number | null;
  bestYoyPct: number | null;
  worstYear: number | null;
  worstYoyPct: number | null;
  lastUpdatedAt: string | null;
};

export type YearEndChartPoint = {
  year: string;
  totalAum: number;
  stocksEur: number | null;
  btcEur: number | null;
  cashEur: number | null;
  taxRefundEur: number | null;
};

export type AumSnapshotInput = {
  snapshotDate: string;
  totalAum: number;
  btcWeightPct?: number | null;
  dayChange?: number | null;
};

/** Pick the year-end snapshot: prefer 31 Dec, else latest December, else latest in year. */
export function pickYearEndSnapshot(
  snapshots: AumSnapshotInput[],
  year: number,
): (AumSnapshotInput & { isExactDec31: boolean }) | null {
  const prefix = `${year}-`;
  const inYear = snapshots.filter((s) => s.snapshotDate.startsWith(prefix));
  if (!inYear.length) return null;

  const dec31 = `${year}-12-31`;
  const exact = inYear.find((s) => s.snapshotDate === dec31);
  if (exact) return { ...exact, isExactDec31: true };

  const december = inYear
    .filter((s) => s.snapshotDate >= `${year}-12-01`)
    .sort((a, b) => b.snapshotDate.localeCompare(a.snapshotDate));
  if (december.length > 0) {
    return { ...december[0], isExactDec31: false };
  }

  const latest = [...inYear].sort((a, b) =>
    b.snapshotDate.localeCompare(a.snapshotDate),
  )[0];
  return { ...latest, isExactDec31: false };
}

export function buildYearEndAumSuggestions(
  snapshots: AumSnapshotInput[],
): YearEndAumSuggestion[] {
  const years = [
    ...new Set(snapshots.map((s) => Number(s.snapshotDate.slice(0, 4)))),
  ].sort((a, b) => b - a);

  const suggestions: YearEndAumSuggestion[] = [];

  for (const year of years) {
    const picked = pickYearEndSnapshot(snapshots, year);
    if (!picked) continue;

    suggestions.push({
      year,
      asOfDate: picked.snapshotDate,
      totalAum: picked.totalAum,
      btcWeightPct: picked.btcWeightPct ?? null,
      isExactDec31: picked.isExactDec31,
      source: "import_snapshot",
    });
  }

  return suggestions;
}

export function buildYearEndAumRows(
  entries: YearEndAumEntry[],
): YearEndAumRow[] {
  const sorted = [...entries].sort((a, b) => b.year - a.year);
  const byYear = new Map(sorted.map((e) => [e.year, e]));

  return sorted.map((entry) => {
    const prior = byYear.get(entry.year - 1);
    let yoyChange: number | null = null;
    let yoyChangePct: number | null = null;
    if (prior && prior.totalAum > 0) {
      yoyChange = entry.totalAum - prior.totalAum;
      yoyChangePct = (yoyChange / prior.totalAum) * 100;
    }

    const dec31 = `${entry.year}-12-31`;
    return {
      ...entry,
      yoyChange,
      yoyChangePct,
      isExactDec31: entry.asOfDate === dec31,
    };
  });
}

export function buildYearEndAumSummary(
  rows: YearEndAumRow[],
): YearEndAumSummary {
  if (!rows.length) {
    return {
      latestYear: null,
      latestAum: null,
      allTimeGrowthEur: null,
      allTimeGrowthPct: null,
      bestYear: null,
      bestYoyPct: null,
      worstYear: null,
      worstYoyPct: null,
      lastUpdatedAt: null,
    };
  }

  const asc = [...rows].sort((a, b) => a.year - b.year);
  const latest = rows[0];
  const first = asc[0];

  let allTimeGrowthEur: number | null = null;
  let allTimeGrowthPct: number | null = null;
  if (first.totalAum > 0 && asc.length > 1) {
    allTimeGrowthEur = latest.totalAum - first.totalAum;
    allTimeGrowthPct = (allTimeGrowthEur / first.totalAum) * 100;
  }

  const withYoy = rows.filter((r) => r.yoyChangePct != null);
  let bestYear: number | null = null;
  let bestYoyPct: number | null = null;
  let worstYear: number | null = null;
  let worstYoyPct: number | null = null;

  for (const row of withYoy) {
    const pct = row.yoyChangePct as number;
    if (bestYoyPct == null || pct > bestYoyPct) {
      bestYoyPct = pct;
      bestYear = row.year;
    }
    if (worstYoyPct == null || pct < worstYoyPct) {
      worstYoyPct = pct;
      worstYear = row.year;
    }
  }

  const lastUpdatedAt = rows.reduce<string | null>((latestIso, row) => {
    if (!latestIso || row.updatedAt > latestIso) return row.updatedAt;
    return latestIso;
  }, null);

  return {
    latestYear: latest.year,
    latestAum: latest.totalAum,
    allTimeGrowthEur,
    allTimeGrowthPct,
    bestYear,
    bestYoyPct,
    worstYear,
    worstYoyPct,
    lastUpdatedAt,
  };
}

export function buildYearEndChartSeries(
  rows: YearEndAumRow[],
): YearEndChartPoint[] {
  return [...rows]
    .sort((a, b) => a.year - b.year)
    .map((row) => ({
      year: String(row.year),
      totalAum: row.totalAum,
      stocksEur: row.stocksEur,
      btcEur: row.btcEur,
      cashEur: row.cashEur,
      taxRefundEur: row.taxRefundEur,
    }));
}

export function yearEndRowHasBreakdown(row: YearEndAumRow): boolean {
  return (
    row.stocksEur != null ||
    row.btcEur != null ||
    row.cashEur != null ||
    row.taxRefundEur != null
  );
}

export function formatYearEndUpdatedAt(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatYearEndLabel(
  date: string,
  isExactDec31: boolean,
): string {
  if (isExactDec31) {
    const year = date.slice(0, 4);
    return `31 Dec ${year}`;
  }
  const [y, m, d] = date.split("-");
  return `${d}.${m}.${y}`;
}

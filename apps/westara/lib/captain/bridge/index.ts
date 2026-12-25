import "server-only";

import { unstable_cache } from "next/cache";
import type { AccountsNetWorthMarketBook } from "@/lib/captain/accounts/accounts-net-worth-ring-shared";
import { getAccountsSettings } from "@/lib/captain/accounts/accounts-settings-query";
import {
  composeBridgeTotals,
  withIlliquidAllocationSlices,
} from "@/lib/captain/accounts/illiquid-net-shared";
import {
  getIlliquidWealthContribution,
  type IlliquidWealthContribution,
} from "@/lib/captain/accounts/illiquid-wealth";
import { emptyBarStatsPresentation } from "@/lib/captain/bridge/bar-stats-shared";
import {
  type BridgeAccountLiveMark,
  bridgeAccountLiveMarksFromRows,
  illiquidIdsForLoanAbsorption,
  standaloneLoanObligations,
} from "@/lib/captain/bridge/bridge-account-card-shared";
import {
  allocationClassKeyForHolding,
  BRIDGE_ALLOCATION_MIN_SLICE_PCT,
  foldAllocationSlicesBelowPct,
} from "@/lib/captain/bridge/bridge-allocation-class-shared";
import {
  allocationDeltaFxNeeds,
  type BridgeAllocationFact,
  buildBridgeAllocationFact,
} from "@/lib/captain/bridge/bridge-allocation-insight-shared";
import {
  type BridgeAllocationGlance,
  bridgeAllocationGlance,
  buildInvestedBridgeAllocationHoldings,
} from "@/lib/captain/bridge/bridge-allocation-scope-shared";
import { allocationTapeCurrency } from "@/lib/captain/bridge/bridge-allocation-tape-shared";
import {
  bridgeHoldingsBook,
  includedStatementSleeveAccountIds,
  withStatementSleevesInRingBook,
} from "@/lib/captain/bridge/bridge-holdings-book-shared";
import { computeBridgeMonthWealthPair } from "@/lib/captain/bridge/bridge-month-wealth-change";
import type { MonthWealthChange } from "@/lib/captain/bridge/bridge-month-wealth-shared";
import { resolveBridgeOpenPnl } from "@/lib/captain/bridge/bridge-pnl-kpi-shared";
import {
  type BridgeAllocationHoldingRow,
  type BridgeAllocationSlice,
  type BridgeDayDrivers,
  type BridgeHeatmapCell,
  type BridgeMover,
  type BridgeMoverSourceRow,
  buildBridgeAllocationHoldings,
  buildBridgeDayDrivers,
  buildBridgeTradableMovers,
  resolveQuotedBridgeDayChange,
} from "@/lib/captain/bridge/bridge-shared";
import {
  computeTreasuryBreakdown,
  type TreasuryBreakdown,
} from "@/lib/captain/bridge/treasury-shared";
import { getNetWorthFleetRows } from "@/lib/captain/budget/budget-cash-fx-networth";
import { assetClassLabel } from "@/lib/captain/core/asset-class-shared";
import { CAPTAIN_BTC_ORANGE } from "@/lib/captain/core/chart-colors-shared";
import { computeMomentumAvg } from "@/lib/captain/fleet";
import type { FleetRow } from "@/lib/captain/fleet/fleet-shared";
import { loadStoredFxToDisplay } from "@/lib/captain/fx/fx-stored-history";
import {
  calculatePortfolioSummary,
  fleetRowsToHoldingInputs,
} from "@/lib/captain/portfolio/calculations";
import { applyHoldingFx } from "@/lib/captain/portfolio/calculations-shared";
import {
  bridgeBarNoFleetDataDetail,
  summarizeMarketFreshnessForLocale,
} from "@/lib/captain/pricing/market-freshness-copy-server";
import {
  barLastUpdatedFromFreshness,
  type MarketFreshnessSummary,
} from "@/lib/captain/pricing/market-freshness-shared";
import { getCaptainProfile } from "@/lib/captain/profile";
import { ensureCaptainProfileForRead } from "@/lib/captain/profile/ensure-captain-profile";
import { withReceivableAllocationSlice } from "@/lib/captain/receivables/receivable-balance-shared";
import { getReceivableWealthContribution } from "@/lib/captain/receivables/receivables-query";
import { getAumSeries } from "@/lib/captain/reports/aum-series";
import {
  listStatementSleeves,
  statementSleeveWealth,
} from "@/lib/captain/statements/statement-query";
import { mergeAllocationParts } from "@/lib/captain/statements/statement-shared";
import {
  type HouseholdPersonFilter,
  parseHouseholdPersonFilter,
  serializeHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import { type CaptainLocale, formatLocaleForUiLocale } from "@/lib/i18n/config";
import { resolveRequestLocale } from "@/lib/i18n/resolve-locale";

export type {
  BridgeAllocationSlice,
  BridgeHeatmapCell,
} from "@/lib/captain/bridge/bridge-shared";

/** Klassen fills — regions kept for an optional Regionen view, never mixed in. */
const ALLOCATION_FILLS: Record<string, string> = {
  bitcoin: CAPTAIN_BTC_ORANGE,
  xbt: "hsl(226 38% 38%)",
  equity: "hsl(217 72% 52%)",
  us_equity: "hsl(217 91% 58%)",
  eu_equity: "hsl(172 55% 42%)",
  etf: "hsl(262 55% 58%)",
  precious_metals: "hsl(24 22% 42%)",
  fund: "hsl(199 45% 42%)",
  bond: "hsl(210 18% 46%)",
  managed: "hsl(32 28% 42%)",
  cash: "hsl(215 16% 52%)",
  other: "hsl(0 0% 45%)",
};

/**
 * Server-side fill fallback (light theme). Live pie uses CSS `--color-*` from
 * ChartContainer theme so dark mode stays correct (mode-readiness).
 */
function allocationFillForKey(key: string): string {
  return ALLOCATION_FILLS[key] ?? ALLOCATION_FILLS.other;
}

export type { BridgeMover } from "@/lib/captain/bridge/bridge-shared";
export type { TreasuryBreakdown } from "@/lib/captain/bridge/treasury-shared";

export type { MarketFreshnessSummary } from "@/lib/captain/pricing/market-freshness-shared";

export type BridgePageData = {
  hasFleetData: boolean;
  baseCurrency: string;
  fxAsOf: string | null;
  fxStale: boolean;
  marketFreshness: MarketFreshnessSummary;
  /** Market AUM (cash + equities + BTC). Day-change and drivers use this. */
  marketAum: number;
  /** Included illiquid nets. 0 when the module is off. */
  illiquidNet: number;
  /** Included loans-given open balance. 0 when none count. */
  receivableNet: number;
  /** Rows inside `receivableNet`. */
  receivableCount?: number;
  /** Snapshot PDF footnotes (type · name · as-of). */
  illiquidFootnotes: IlliquidWealthContribution["footnotes"];
  /**
   * Homes omitted because an FX rate is missing.
   * Linked loans are absorbed with these ids and are not a second Restschuld.
   */
  fxExcludedHomeIds: string[];
  /**
   * True when a home or a holding was left out of the gold total for a missing rate.
   * The Übersicht page also counts a standalone loan before it shows the note.
   */
  fxRateMissing: boolean;
  /** Holdings left out because the FX rate is missing. Homes are `fxExcludedHomeIds`. */
  fxMissingHoldingCount: number;
  /**
   * marketAum + illiquidNet + receivableNet.
   * Übersicht gold (chart, Konten Netto, Allokation center) also adds a
   * Kredit Restschuld that no contributing Sachwert already nets.
   * Category percentages stay on this asset book.
   */
  totalWealth: number;
  totalAum: number;
  /**
   * Live base marks keyed by account id. Übersicht Konten uses these
   * instead of the last saved cent mark. Empty when the book has no holdings.
   */
  accountLiveMarks: Record<string, BridgeAccountLiveMark>;
  /** Managed-strategy Endwert. The Konten card adds this to the depot line. */
  statementSleeveNet?: number;
  /** Depots holding a counted Strategie. The card counts each Depot once. */
  statementSleeveAccountIds?: string[];
  /** Quote day P&L. Null when there is no tradable mark. */
  dayChange: number | null;
  dayChangePct: number | null;
  btcWeightPct: number;
  treasury: TreasuryBreakdown;
  momentumAvg: number | null;
  positionCount: number;
  allocation: BridgeAllocationSlice[];
  /** Top holdings by weight for Bridge allocation Holdings mode. */
  allocationHoldings: BridgeAllocationHoldingRow[];
  /**
   * Anlagen holdings. Cash is omitted before the top-N cap.
   * Weights use the invested sleeve (equities + Bitcoin).
   */
  allocationHoldingsInvested: BridgeAllocationHoldingRow[];
  /** Klassen · Positionen for the full wealth chart. */
  allocationGlance: BridgeAllocationGlance;
  /** Same glance for Anlagen: no cash, Sachwerte, or loans given. */
  allocationGlanceInvested: BridgeAllocationGlance;
  /**
   * Quiet deterministic fact under Allokation (e.g. BTC share high).
   * Null when history cannot support the claim.
   */
  allocationFact: BridgeAllocationFact | null;
  heatmap: BridgeHeatmapCell[];
  /** Intraday |%| leaders for AI / legacy consumers. */
  topMovers: BridgeMover[];
  /** Quiet day-change enrichment under the KPI (full book, € contribution). */
  dayDrivers: BridgeDayDrivers | null;
  /** Open-book unrealized P&L vs cost (null when cost basis unknown). */
  openPnl: number | null;
  openPnlPct: number | null;
  /**
   * Realized KPI from the same per-person event groups as month-wealth.
   * Null only when fold fails (not when zero sells).
   */
  realizedYtdPnl: number | null;
  realizedYtdPct: number | null;
  realizedYtdYear: number | null;
  realizedAllTimePnl: number | null;
  realizedAllTimePct: number | null;
  realizedSellCount: number | null;
  monthChange: MonthWealthChange | null;
  previousMonthChange: MonthWealthChange | null;
};

export type BridgeBarStats = {
  aumLabel: string;
  aumLabelCompact: string;
  /** Portfolio reporting currency for signed AUM / day labels. */
  baseCurrency: string;
  hasData: boolean;
  /** Market AUM (cash + equities + BTC). Day-change uses this. */
  marketAum: number;
  /** Gold number — market AUM + included illiquid nets + standalone Kredit Restschuld. */
  totalWealth: number;
  /**
   * CaptainsBar / bar-stats API gold. Same as `totalWealth`.
   * Do not treat this as market AUM — that is `marketAum`.
   */
  totalAum: number;
  /** Quote day P&L. Null when there is no tradable mark. */
  dayChange: number | null;
  dayChangePct: number | null;
  btcWeightPct: number;
  treasury: TreasuryBreakdown;
  lastUpdated: string;
  lastUpdatedTitle: string;
  /** Relative freshest mark for quiet bar label (null when unknown). */
  priceRelativeLabel: string | null;
  needsFeedCount: number;
};

/**
 * Klassen book: ETF · Aktien · Edelmetalle · Bargeld · Bitcoin · Sonstiges.
 * Listing regions (US/EU) roll into Aktien — never mixed as separate slices.
 * Edelmetalle is quoted certificates only. Cash is one Bargeld bucket.
 * Slices under 3% fold into other.
 */
function buildAllocation(
  rows: FleetRow[],
  totalAum: number,
  _baseCurrency?: string,
): BridgeAllocationSlice[] {
  const buckets = new Map<string, number>();
  for (const row of rows) {
    const value = row.marketValue ?? 0;
    if (!(value > 0)) continue;
    const key = allocationClassKeyForHolding({
      assetClass: row.assetClass,
      isin: row.instrumentIsin,
      name: row.name,
      symbol: row.symbol,
      quoteMode: row.quoteMode,
    });
    buckets.set(key, (buckets.get(key) ?? 0) + value);
  }

  const classLabel = (key: string): string => {
    if (key === "equity") return "Equities";
    if (key === "precious_metals") return "Precious metals";
    if (key === "fund") return "Funds";
    if (key === "bond") return "Bonds";
    if (key === "managed") return "Managed";
    if (key === "bitcoin") return "Bitcoin BTC";
    if (key === "xbt") return "Bitcoin XBT";
    if (key === "cash") return assetClassLabel("cash");
    return assetClassLabel(key);
  };

  const slices: BridgeAllocationSlice[] = [...buckets.entries()]
    .filter(([, value]) => value > 0)
    .map(([key, value]) => ({
      key,
      label: classLabel(key),
      value,
      pct: totalAum > 0 ? (value / totalAum) * 100 : 0,
      fill: allocationFillForKey(key),
    }))
    .sort((a, b) => b.value - a.value);

  return foldAllocationSlicesBelowPct(slices, totalAum, {
    minPct: BRIDGE_ALLOCATION_MIN_SLICE_PCT,
    createOther: (folded) => ({
      key: "other",
      label: assetClassLabel("other"),
      value: folded.value,
      pct: folded.pct,
      fill: allocationFillForKey("other"),
    }),
    mergeOther: (existing, folded) => ({
      ...existing,
      value: folded.value,
      pct: folded.pct,
    }),
  });
}

/**
 * Day % from Fleet marks (listing-aware price_cache) — never unrealized total
 * P&L and never AUM-vs-yesterday. Missing marks are omitted so Tag can stay
 * hidden instead of printing a fake flat day.
 */
function tradableMoversFromFleetRows(rows: FleetRow[]): BridgeMover[] {
  if (!rows.length) return [];
  const sources: BridgeMoverSourceRow[] = [];
  for (const row of rows) {
    const changePct = row.dayChangePct;
    const marketValue = row.marketValue ?? 0;
    if (row.quoteMode === "statement") continue;
    if (marketValue <= 0 || changePct == null || !Number.isFinite(changePct)) {
      continue;
    }
    sources.push({
      id: row.id,
      accountId: row.accountId,
      symbol: row.symbol,
      name: row.name,
      assetClass: row.assetClass,
      changePct,
      momentumScore: row.momentum.score,
      marketValue,
    });
  }
  return buildBridgeTradableMovers(sources);
}

/** Intraday |%| leaders for AI context (BTC reserved, equities fill to 8). */
function pickTopMoversByDayPct(
  tradable: BridgeMover[],
  limit = 8,
): BridgeMover[] {
  if (limit <= 0 || !tradable.length) return [];
  const treasury = tradable.filter((m) => m.fleetView === "btc");
  const equities = tradable
    .filter((m) => m.fleetView !== "btc")
    .sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct))
    .slice(0, Math.max(0, limit - treasury.length));
  return [...treasury, ...equities];
}

function emptyTreasuryBreakdown(): TreasuryBreakdown {
  return {
    totalAum: 0,
    cashValue: 0,
    btcValue: 0,
    xbtValue: 0,
    equitiesValue: 0,
    debtValue: 0,
    cashPct: 0,
    btcPct: 0,
    xbtPct: 0,
    equitiesPct: 0,
    cashCurrencies: [],
    cashAsOfDate: null,
  };
}

function marketFreshnessForRows(
  rows: FleetRow[],
  fxAsOf: string | null,
  fxStale: boolean,
  locale: CaptainLocale,
): MarketFreshnessSummary {
  return summarizeMarketFreshnessForLocale(
    locale,
    rows.map((row) => ({
      priceUpdatedAt: row.priceUpdatedAt,
      priceFeedStatus: row.priceFeedStatus,
    })),
    { fxAsOf, fxStale },
  );
}

function emptyBridgeData(
  baseCurrency = "EUR",
  locale: CaptainLocale = "en",
): BridgePageData {
  return {
    hasFleetData: false,
    baseCurrency,
    fxAsOf: null,
    fxStale: false,
    marketFreshness: summarizeMarketFreshnessForLocale(locale, []),
    marketAum: 0,
    illiquidNet: 0,
    receivableNet: 0,
    illiquidFootnotes: [],
    fxExcludedHomeIds: [],
    fxRateMissing: false,
    fxMissingHoldingCount: 0,
    totalWealth: 0,
    totalAum: 0,
    accountLiveMarks: {},
    dayChange: null,
    dayChangePct: null,
    btcWeightPct: 0,
    treasury: emptyTreasuryBreakdown(),
    momentumAvg: null,
    positionCount: 0,
    allocation: [],
    allocationHoldings: [],
    allocationHoldingsInvested: [],
    allocationGlance: { classCount: 0, positionCount: 0 },
    allocationGlanceInvested: { classCount: 0, positionCount: 0 },
    allocationFact: null,
    heatmap: [],
    topMovers: [],
    dayDrivers: null,
    openPnl: null,
    openPnlPct: null,
    realizedYtdPnl: null,
    realizedYtdPct: null,
    realizedYtdYear: null,
    realizedAllTimePnl: null,
    realizedAllTimePct: null,
    realizedSellCount: null,
    monthChange: null,
    previousMonthChange: null,
  };
}

async function portfolioTotalsForRows(rows: FleetRow[], baseCurrency: string) {
  const summary = await calculatePortfolioSummary(
    fleetRowsToHoldingInputs(rows),
    baseCurrency,
  );
  const enrichedById = new Map(
    summary.enrichedHoldings.map((h) => [h.id ?? h.symbol, h]),
  );
  const enrichedRows = rows.map((row) => {
    const enriched = enrichedById.get(row.id) ?? enrichedById.get(row.symbol);
    if (!enriched) return row;
    return applyHoldingFx(row, enriched);
  });
  const open = resolveBridgeOpenPnl({
    totalUnrealizedPnlBase: summary.totalUnrealizedPnlBase,
    totalUnrealizedPnlPct: summary.totalUnrealizedPnlPct,
    totalCostBasisBase: summary.totalCostBasisBase,
  });
  return {
    rows: enrichedRows,
    totalAum: summary.totalMarketValueBase,
    byAccount: summary.byAccount,
    fxAsOf: summary.fxAsOf,
    fxStale: summary.fxStale,
    openPnl: open?.pnl ?? null,
    openPnlPct: open?.pct ?? null,
    fxMissingCount: summary.fxMissingCount,
  };
}

async function loadKontenRingMarketBookUncached(
  userId: string,
  personFilter: HouseholdPersonFilter,
): Promise<AccountsNetWorthMarketBook> {
  const [profile, fleetRows, sleeves] = await Promise.all([
    getCaptainProfile(userId),
    getNetWorthFleetRows(userId, personFilter),
    listStatementSleeves(userId, personFilter),
  ]);
  if (fleetRows.length === 0) {
    // Strategien alone still count, as on Vermögen (2026-12-22).
    return withStatementSleevesInRingBook(
      { marketAum: 0, cashAum: 0, investedAum: 0, btcAum: 0, marks: {} },
      sleeves,
    );
  }
  const portfolio = await portfolioTotalsForRows(
    fleetRows,
    profile.baseCurrency,
  );
  const treasury = computeTreasuryBreakdown(
    portfolio.rows,
    portfolio.totalAum,
    { baseCurrency: profile.baseCurrency },
  );
  const live = bridgeAccountLiveMarksFromRows(portfolio.rows);
  const marks: Record<
    string,
    { value: number; cash: number; invested: number; btc: number; xbt: number }
  > = {};
  for (const [id, mark] of Object.entries(live)) {
    marks[id] = {
      value: mark.value,
      cash: mark.cash ?? 0,
      invested: mark.invested ?? 0,
      btc: mark.btc ?? 0,
      xbt: mark.xbt ?? 0,
    };
  }
  return withStatementSleevesInRingBook(
    {
      marketAum: portfolio.totalAum,
      cashAum: treasury.cashValue,
      investedAum:
        treasury.btcValue + treasury.xbtValue + treasury.equitiesValue,
      btcAum: treasury.btcValue,
      marks,
    },
    sleeves,
  );
}

/**
 * FX market book the Konten ring shares with Übersicht.
 * Same holdings path as `getBridgePageData`: portfolioTotalsForRows, then treasury.
 */
export async function loadKontenRingMarketBook(
  userId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<AccountsNetWorthMarketBook> {
  if (process.env.NODE_ENV === "test") {
    return loadKontenRingMarketBookUncached(userId, personFilter);
  }
  const personKey = serializeHouseholdPersonFilter(personFilter);
  return unstable_cache(
    async (uid: string, person: string): Promise<AccountsNetWorthMarketBook> =>
      loadKontenRingMarketBookUncached(uid, parseHouseholdPersonFilter(person)),
    ["konten-ring-market-book-v1"],
    {
      revalidate: 30,
      tags: [`bridge-page-${userId}`, `fleet-page-${userId}`],
    },
  )(userId, personKey);
}

export async function getBridgePageData(
  userId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<BridgePageData> {
  // Locale uses cookies/headers — must stay outside unstable_cache.
  const locale = await resolveRequestLocale();
  const personKey = serializeHouseholdPersonFilter(personFilter);
  // Missing users row throws here so the cache does not store the failure.
  await ensureCaptainProfileForRead(userId);

  // Performance: short cache + no eager apply on load.
  return unstable_cache(
    async (
      uid: string,
      loc: CaptainLocale,
      person: string,
    ): Promise<BridgePageData> => {
      const filter = parseHouseholdPersonFilter(person);
      const profile = await getCaptainProfile(uid);
      const baseCurrency = profile.baseCurrency;

      const [rows, illiquid, receivable, aumSeries, sleeves] =
        await Promise.all([
          getNetWorthFleetRows(uid, filter),
          getIlliquidWealthContribution(uid, filter),
          getReceivableWealthContribution(uid, filter),
          getAumSeries(uid, "1y", filter),
          listStatementSleeves(uid, filter),
        ]);
      const sleeveWealth = statementSleeveWealth(sleeves);
      const statementSleeveAccountIds =
        includedStatementSleeveAccountIds(sleeves);
      if (rows.length === 0) {
        const empty = emptyBridgeData(baseCurrency, loc);
        // Strategien alone still count under Anlagen → Depots (2026-12-21).
        const book = bridgeHoldingsBook({
          markedRows: [],
          holdingsAum: 0,
          sleeveNet: sleeveWealth.net,
          baseCurrency,
        });
        const totals = composeBridgeTotals({
          marketAum: book.quotedAum,
          illiquidNet: illiquid.netSum,
          contributingCount: illiquid.contributingCount,
          receivableNet: receivable.netSum,
          statementNet: book.statementNet,
        });
        const fxRateMissing =
          illiquid.fxExcludedHomeIds.length > 0 || receivable.fxMissing;
        if (
          totals.contributingCount === 0 &&
          totals.receivableNet === 0 &&
          totals.statementNet === 0
        ) {
          if (!fxRateMissing) return empty;
          return {
            ...empty,
            fxExcludedHomeIds: illiquid.fxExcludedHomeIds,
            fxRateMissing: true,
          };
        }
        return {
          ...empty,
          marketAum: totals.marketAum,
          illiquidNet: totals.illiquidNet,
          receivableNet: totals.receivableNet,
          receivableCount: receivable.includedCount,
          illiquidFootnotes: illiquid.footnotes,
          fxExcludedHomeIds: illiquid.fxExcludedHomeIds,
          fxRateMissing,
          totalWealth: totals.totalWealth,
          totalAum: totals.marketAum,
          treasury: book.treasury,
          statementSleeveNet: sleeveWealth.net,
          statementSleeveAccountIds,
          allocation: mergeAllocationParts(
            withReceivableAllocationSlice(
              withIlliquidAllocationSlices(
                [],
                totals.illiquidNet,
                totals.contributingCount,
                totals.totalWealth,
                "",
                "#78716c",
              ),
              totals.receivableNet,
              totals.totalWealth,
              "",
            ),
            sleeveWealth.parts,
            totals.totalWealth,
            (part) => ({
              key: part.key,
              label: part.key,
              value: part.value,
              pct: 0,
              fill: allocationFillForKey(part.key),
            }),
          ),
          hasFleetData: totals.statementNet > 0 || totals.totalWealth !== 0,
        };
      }
      const portfolio = await portfolioTotalsForRows(rows, baseCurrency);
      const book = bridgeHoldingsBook({
        markedRows: portfolio.rows,
        holdingsAum: portfolio.totalAum,
        sleeveNet: sleeveWealth.net,
        baseCurrency,
      });

      const totals = composeBridgeTotals({
        marketAum: book.quotedAum,
        illiquidNet: illiquid.netSum,
        contributingCount: illiquid.contributingCount,
        receivableNet: receivable.netSum,
        statementNet: book.statementNet,
      });
      const marketAum = totals.marketAum;
      const tradableMovers = tradableMoversFromFleetRows(portfolio.rows);
      const topMovers = pickTopMoversByDayPct(tradableMovers);
      const quotedDay = resolveQuotedBridgeDayChange({
        movers: tradableMovers,
        totalAum: marketAum,
      });
      const dayChange = quotedDay?.dayChange ?? null;
      const dayChangePct = quotedDay?.dayChangePct ?? null;

      const treasury = book.treasury;
      const holdingSources = portfolio.rows.map((row) => ({
        id: row.id,
        accountId: row.accountId,
        symbol: row.symbol,
        name: row.name,
        assetClass: row.assetClass,
        marketValue: row.marketValue ?? 0,
        currency: row.currency,
        sparklineCloses: row.sparklineCloses,
        sparklineDates: row.sparklineDates,
        quoteCurrency: allocationTapeCurrency({
          assetClass: row.assetClass,
          symbol: row.symbol,
          pricingTicker: row.pricingTicker,
        }),
      }));
      const allocationFact = buildBridgeAllocationFact(treasury, aumSeries);
      // FX map and month wealth do not depend on each other. Allocation
      // holdings are built from the FX result after both finish.
      const [fxToDisplay, monthWealth] = await Promise.all([
        loadStoredFxToDisplay(
          allocationDeltaFxNeeds(holdingSources, baseCurrency),
          baseCurrency,
        ),
        computeBridgeMonthWealthPair(uid, {
          totalAum: marketAum,
          cashAum: treasury.cashValue,
          rows: portfolio.rows,
          personFilter: filter,
        }),
      ]);
      const allocationOptions = {
        displayCurrency: baseCurrency,
        fxToDisplay,
      };
      const { monthChange, previousMonthChange, realized } = monthWealth;

      return {
        hasFleetData: true,
        baseCurrency,
        fxAsOf: portfolio.fxAsOf,
        fxStale: portfolio.fxStale,
        marketFreshness: marketFreshnessForRows(
          portfolio.rows,
          portfolio.fxAsOf,
          portfolio.fxStale,
          loc,
        ),
        marketAum: totals.marketAum,
        illiquidNet: totals.illiquidNet,
        receivableNet: totals.receivableNet,
        receivableCount: receivable.includedCount,
        illiquidFootnotes: illiquid.footnotes,
        fxExcludedHomeIds: illiquid.fxExcludedHomeIds,
        fxMissingHoldingCount: portfolio.fxMissingCount,
        fxRateMissing:
          portfolio.fxMissingCount > 0 ||
          illiquid.fxExcludedHomeIds.length > 0 ||
          receivable.fxMissing,
        totalWealth: totals.totalWealth,
        totalAum: totals.marketAum,
        accountLiveMarks: bridgeAccountLiveMarksFromRows(portfolio.rows),
        statementSleeveNet: sleeveWealth.net,
        statementSleeveAccountIds,
        dayChange,
        dayChangePct,
        btcWeightPct: treasury.btcPct,
        treasury,
        // Kept for AI insights / family context — not shown on Bridge UI.
        momentumAvg: computeMomentumAvg(portfolio.rows),
        positionCount: portfolio.rows.length,
        allocation: mergeAllocationParts(
          withReceivableAllocationSlice(
            withIlliquidAllocationSlices(
              buildAllocation(portfolio.rows, portfolio.totalAum, baseCurrency),
              totals.illiquidNet,
              totals.contributingCount,
              totals.totalWealth,
              "",
              "#78716c",
            ),
            totals.receivableNet,
            totals.totalWealth,
            "",
          ),
          sleeveWealth.parts,
          totals.totalWealth,
          (part) => ({
            key: part.key,
            label:
              part.key === "managed"
                ? "Managed"
                : part.key === "bond"
                  ? "Bonds"
                  : part.key,
            value: part.value,
            pct: 0,
            fill: allocationFillForKey(part.key),
          }),
        ),
        // Positionen list report funds, so they divide by the book that
        // holds them, not the quoted Tag book (2026-12-21).
        allocationHoldings: buildBridgeAllocationHoldings(
          holdingSources,
          book.positionsAum,
          allocationOptions,
        ),
        allocationHoldingsInvested: buildInvestedBridgeAllocationHoldings(
          holdingSources,
          book.investedPositionsAum,
          allocationOptions,
        ),
        allocationGlance: bridgeAllocationGlance(portfolio.rows, {
          illiquidNet: totals.illiquidNet,
          illiquidContributing: totals.contributingCount,
          receivableNet: totals.receivableNet,
        }),
        allocationGlanceInvested: bridgeAllocationGlance(portfolio.rows, {
          invested: true,
        }),
        allocationFact,
        // Heatmap is Radar-only; skip work on Bridge morning path.
        heatmap: [],
        topMovers,
        dayDrivers:
          dayChange != null
            ? buildBridgeDayDrivers(tradableMovers, {
                totalAum: marketAum,
                dayChange,
              })
            : null,
        openPnl: portfolio.openPnl,
        openPnlPct: portfolio.openPnlPct,
        realizedYtdPnl: realized.realizedYtdPnl,
        realizedYtdPct: realized.realizedYtdPct,
        realizedYtdYear: realized.realizedYtdYear,
        realizedAllTimePnl: realized.realizedAllTimePnl,
        realizedAllTimePct: realized.realizedAllTimePct,
        realizedSellCount: realized.realizedSellCount,
        monthChange,
        previousMonthChange,
      };
    },
    // v31: Anlagen counts report funds and Strategien; Positionen add to 100 %.
    ["bridge-page-data-v31"],
    { revalidate: 30, tags: [`bridge-page-${userId}`] },
  )(userId, locale, personKey);
}

export async function getBridgeBarStats(
  userId: string,
): Promise<BridgeBarStats> {
  // Household chrome: always All, independent of the page `?person=` chip.
  // Locale uses cookies/headers — must stay outside unstable_cache.
  const locale = await resolveRequestLocale();
  // Missing users row throws here so the cache does not store the failure.
  await ensureCaptainProfileForRead(userId);

  return unstable_cache(
    async (uid: string, loc: CaptainLocale): Promise<BridgeBarStats> => {
      // One round: none of these reads needs another's result.
      const [rows, illiquid, receivable, sleeves, accountRows, profile] =
        await Promise.all([
          getNetWorthFleetRows(uid),
          getIlliquidWealthContribution(uid, { kind: "all" }),
          getReceivableWealthContribution(uid, { kind: "all" }),
          listStatementSleeves(uid, { kind: "all" }),
          getAccountsSettings(uid, { kind: "all" }),
          getCaptainProfile(uid),
        ]);
      const sleeveWealth = statementSleeveWealth(sleeves);
      const loanObligation = standaloneLoanObligations(
        accountRows,
        illiquidIdsForLoanAbsorption(
          illiquid.footnotes.map((note) => note.accountId),
          illiquid.fxExcludedHomeIds,
        ),
      ).total;
      const { formatMoney } = await import("@/lib/captain/core/formatters");
      const formatLocale = formatLocaleForUiLocale(loc);

      if (rows.length === 0) {
        const totals = composeBridgeTotals({
          marketAum: 0,
          illiquidNet: illiquid.netSum,
          contributingCount: illiquid.contributingCount,
          receivableNet: receivable.netSum,
          statementNet: sleeveWealth.net,
        });
        if (
          totals.contributingCount === 0 &&
          loanObligation === 0 &&
          totals.receivableNet === 0 &&
          totals.statementNet === 0
        ) {
          return {
            ...emptyBarStatsPresentation(),
            baseCurrency: profile.baseCurrency,
            marketAum: 0,
            totalWealth: 0,
            totalAum: 0,
            dayChange: null,
            dayChangePct: null,
            btcWeightPct: 0,
            treasury: emptyTreasuryBreakdown(),
            hasData: false as const,
            lastUpdated: "—",
            lastUpdatedTitle: bridgeBarNoFleetDataDetail(loc),
            priceRelativeLabel: null,
            needsFeedCount: 0,
          };
        }
        return {
          ...emptyBarStatsPresentation(),
          baseCurrency: profile.baseCurrency,
          aumLabel: formatMoney(
            totals.totalWealth + loanObligation,
            profile.baseCurrency,
            true,
            formatLocale,
          ),
          aumLabelCompact: formatMoney(
            totals.totalWealth + loanObligation,
            profile.baseCurrency,
            false,
            formatLocale,
          ),
          marketAum: totals.marketAum,
          totalWealth: totals.totalWealth + loanObligation,
          totalAum: totals.totalWealth + loanObligation,
          dayChange: null,
          dayChangePct: null,
          btcWeightPct: 0,
          treasury: emptyTreasuryBreakdown(),
          hasData: true as const,
          lastUpdated: "—",
          lastUpdatedTitle: bridgeBarNoFleetDataDetail(loc),
          priceRelativeLabel: null,
          needsFeedCount: 0,
        };
      }

      // Performance: skip eager apply here.
      const portfolio = await portfolioTotalsForRows(
        rows,
        profile.baseCurrency,
      );

      const book = bridgeHoldingsBook({
        markedRows: portfolio.rows,
        holdingsAum: portfolio.totalAum,
        sleeveNet: sleeveWealth.net,
        baseCurrency: profile.baseCurrency,
      });
      const totals = composeBridgeTotals({
        marketAum: book.quotedAum,
        illiquidNet: illiquid.netSum,
        contributingCount: illiquid.contributingCount,
        receivableNet: receivable.netSum,
        statementNet: book.statementNet,
      });
      const marketAum = totals.marketAum;
      const totalWealth = totals.totalWealth + loanObligation;
      const tradableMovers = tradableMoversFromFleetRows(portfolio.rows);
      const quotedDay = resolveQuotedBridgeDayChange({
        movers: tradableMovers,
        totalAum: marketAum,
      });
      const dayChange = quotedDay?.dayChange ?? null;
      const dayChangePct = quotedDay?.dayChangePct ?? null;

      const treasury = book.treasury;

      const marketFreshness = marketFreshnessForRows(
        portfolio.rows,
        portfolio.fxAsOf,
        portfolio.fxStale,
        loc,
      );

      return {
        aumLabel: formatMoney(
          totalWealth,
          profile.baseCurrency,
          true,
          formatLocale,
        ),
        aumLabelCompact: formatMoney(
          totalWealth,
          profile.baseCurrency,
          false,
          formatLocale,
        ),
        baseCurrency: profile.baseCurrency,
        hasData: true,
        marketAum: totals.marketAum,
        totalWealth,
        totalAum: totalWealth,
        dayChange,
        dayChangePct,
        btcWeightPct: treasury.btcPct,
        treasury,
        lastUpdated: barLastUpdatedFromFreshness(marketFreshness),
        lastUpdatedTitle: marketFreshness.detailTitle,
        priceRelativeLabel: marketFreshness.priceRelativeLabel,
        needsFeedCount: marketFreshness.needsFeedCount,
      };
    },
    // v9: statement books count in the gold total and stay out of Tag.
    ["bridge-bar-stats-v9"],
    { revalidate: 30, tags: [`bridge-bar-${userId}`] },
  )(userId, locale);
}

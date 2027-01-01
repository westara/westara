/**
 * Demo household for the report PDFs: one invented book, used by the PDF tests
 * and by local sample renders. No real people, accounts, or bank data.
 */

import { inflateSync } from "node:zlib";

import type { AccountStatementDocument } from "@/lib/captain/accounts/account-statement-shared";
import { ACCOUNT_TYPE_VALUES } from "@/lib/captain/accounts/account-type-mapping-shared";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import type { StockIntelligenceResult } from "@/lib/captain/ai/ai-intelligence-shared";
import type { HouseholdSnapshotExportInput } from "@/lib/captain/bridge/household-snapshot-export-shared";
import { budgetCategoryMessageKey } from "@/lib/captain/budget/budget-category-slugs";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";
import type { FleetRow } from "@/lib/captain/fleet/fleet-shared";
import type {
  YearEndAumRow,
  YearEndAumSummary,
} from "@/lib/captain/reports/aum-report-shared";
import type { ClosedPositionRow } from "@/lib/captain/reports/closed-positions-shared";
import type { DividendRow } from "@/lib/captain/reports/dividends-shared";
import type {
  RealizedReportTotals,
  RealizedYearSummary,
} from "@/lib/captain/reports/realized-report-shared";
import type { CaptainLocale } from "@/lib/i18n/config";

export const DEMO_GENERATED_AT = new Date("2026-12-29T09:30:00");
export const DEMO_CAPTAIN = "Familie Muster";

type MessageTree = { [key: string]: MessageTree | string };

/** Dotted read from a message catalog; throws so a renamed key is noticed. */
export function demoMessage(messages: unknown, path: string): string {
  let node: unknown = messages;
  for (const key of path.split(".")) {
    node = (node as MessageTree | undefined)?.[key];
  }
  if (typeof node !== "string") throw new Error(`No message at ${path}`);
  return node;
}

export function demoMessageGroup(
  messages: unknown,
  path: string,
): Record<string, string> {
  let node: unknown = messages;
  for (const key of path.split(".")) {
    node = (node as MessageTree | undefined)?.[key];
  }
  if (typeof node !== "object" || node == null) {
    throw new Error(`No message group at ${path}`);
  }
  return node as Record<string, string>;
}

export function demoFleetRow(overrides: Partial<FleetRow>): FleetRow {
  const marketValue = overrides.marketValue ?? 0;
  const costBasis = overrides.costBasis ?? 0;
  return {
    id: overrides.symbol ?? "row",
    symbol: "DEMO",
    name: null,
    accountId: "depot",
    accountName: "Hausdepot",
    accountColor: null,
    ownerLabel: null,
    assetClass: "equity",
    currency: "EUR",
    quantity: 1,
    avgCost: null,
    lastPrice: null,
    sharePnl: null,
    lastPurchaseDate: null,
    dayChangePct: null,
    weightPct: null,
    sector: null,
    roic: null,
    ev: null,
    ebitda: null,
    notes: null,
    momentum: {
      score: null,
      signal: null,
      rsi14: null,
      macd: null,
      macdSignal: null,
      strength52w: null,
    },
    sparklineCloses: [],
    pricingTicker: null,
    instrumentIsin: null,
    instrumentWkn: null,
    priceFeedStatus: "ok" as FleetRow["priceFeedStatus"],
    priceUpdatedAt: null,
    unrealizedPnl: marketValue - costBasis,
    unrealizedPct:
      costBasis > 0 ? ((marketValue - costBasis) / costBasis) * 100 : null,
    ...overrides,
    marketValue,
    costBasis,
  };
}

const HOLDINGS: Array<
  [string, string, string, number, number, number, string]
> = [
  ["VWCE", "Vanguard FTSE All-World", "etf", 812, 118_552, 84_300, "Hausdepot"],
  ["MSFT", "Microsoft", "equity", 96, 41_280, 24_960, "Hausdepot"],
  ["ALV", "Allianz", "equity", 110, 34_650, 25_190, "Hausdepot"],
  ["SAP", "SAP", "equity", 140, 32_340, 18_900, "Hausdepot"],
  ["EUNA", "iShares Global Aggregate", "etf", 5_200, 25_480, 27_040, "Depot B"],
  ["NOVO-B", "Novo Nordisk", "equity", 320, 15_360, 27_200, "Depot B"],
  ["ASML", "ASML Holding", "equity", 18, 14_220, 11_340, "Depot B"],
  ["MUV2", "Munich Re", "equity", 22, 12_100, 8_140, "Hausdepot"],
  ["NESN", "Nestlé", "equity", 105, 8_925, 10_815, "Depot B"],
  ["SHEL", "Shell", "equity", 210, 6_720, 5_670, "Depot B"],
];

export function demoFleetRows(): FleetRow[] {
  const total = 372_727;
  return HOLDINGS.map(([symbol, name, assetClass, qty, value, cost, account]) =>
    demoFleetRow({
      id: symbol,
      symbol,
      name,
      assetClass,
      quantity: qty,
      marketValue: value,
      costBasis: cost,
      weightPct: (value / total) * 100,
      accountName: account,
      accountId: account,
    }),
  );
}

export function demoAccount(
  overrides: Partial<AccountSettingsRow> = {},
): AccountSettingsRow {
  return {
    id: "acct",
    name: "Hausdepot",
    slug: "hausdepot",
    accountType: "bank_portfolio",
    nativeCurrency: "EUR",
    ownerLabel: "Anna",
    attribution: "mine",
    color: null,
    connectionStatus: "disconnected",
    isActive: true,
    iban: null,
    ibanLast4: null,
    hasStoredFullIban: false,
    institutionName: "Musterbank",
    externalRef: null,
    network: null,
    notes: null,
    positionCount: 0,
    btcQuantity: 0,
    totalValue: 0,
    costBasisBase: 0,
    transactionCount: 0,
    netFlowEur: 0,
    cashValue: 0,
    btcValue: 0,
    equitiesValue: 0,
    ...overrides,
  };
}

export function demoAccounts(): AccountSettingsRow[] {
  return [
    demoAccount({
      id: "1",
      positionCount: 6,
      totalValue: 239_122,
      equitiesValue: 238_922,
      cashValue: 200,
      transactionCount: 148,
    }),
    demoAccount({
      id: "2",
      name: "Depot B",
      ownerLabel: "Ben",
      positionCount: 5,
      totalValue: 70_705,
      equitiesValue: 70_705,
      transactionCount: 61,
    }),
    demoAccount({
      id: "3",
      name: "Hardware Wallet",
      accountType: "btc_wallet",
      network: "bitcoin",
      btcQuantity: 0.42,
      totalValue: 36_400,
      btcValue: 36_400,
      transactionCount: 23,
    }),
    demoAccount({
      id: "4",
      name: "Tagesgeld",
      accountType: "bank_cash",
      ownerLabel: "Anna",
      totalValue: 18_500,
      cashValue: 18_500,
      actualsCount: 24,
    }),
    demoAccount({
      id: "5",
      name: "Girokonto",
      accountType: "bank_cash",
      ownerLabel: "Ben",
      totalValue: 8_000,
      cashValue: 8_000,
      actualsCount: 412,
    }),
  ];
}

const STATEMENT_LINES: Array<[string, string, number]> = [
  ["2026-10-01", "Gehalt Beispiel GmbH", 4_280],
  ["2026-10-01", "Miete Musterstraße 1", -1_420],
  ["2026-10-02", "Stadtwerke Strom und Gas", -186.4],
  ["2026-10-05", "Supermarkt am Platz", -94.12],
  ["2026-10-08", "Monatskarte Nahverkehr", -58],
  ["2026-10-12", "Supermarkt am Platz", -121.77],
  ["2026-10-15", "Kindergeld", 510],
  ["2026-10-19", "Musikschule", -84],
  ["2026-10-23", "Restaurant Zur Linde", -72.5],
  ["2026-10-30", "Übertrag Tagesgeld", -900],
  ["2026-11-02", "Gehalt Beispiel GmbH", 4_280],
  ["2026-11-02", "Miete Musterstraße 1", -1_420],
  ["2026-11-06", "Supermarkt am Platz", -138.2],
  ["2026-11-11", "Hausratversicherung", -212],
  ["2026-11-15", "Kindergeld", 510],
  ["2026-11-20", "Autowerkstatt Beispiel", -640.9],
  ["2026-11-27", "Supermarkt am Platz", -102.35],
  ["2026-11-30", "Übertrag Tagesgeld", -900],
  ["2026-12-01", "Gehalt Beispiel GmbH", 6_150],
  ["2026-12-01", "Miete Musterstraße 1", -1_420],
  ["2026-12-05", "Geschenke", -318.6],
  ["2026-12-12", "Supermarkt am Platz", -164.05],
  ["2026-12-15", "Kindergeld", 510],
  ["2026-12-18", "Bahnfahrt Familie", -211.8],
  ["2026-12-22", "Übertrag Tagesgeld", -1_500],
];

export function demoStatement(): AccountStatementDocument {
  const opening = 3_214.6;
  let balance = opening;
  let inflow = 0;
  let outflow = 0;
  const rows = STATEMENT_LINES.map(([date, text, signedAmount]) => {
    balance = Math.round((balance + signedAmount) * 100) / 100;
    if (signedAmount > 0) inflow += signedAmount;
    else outflow -= signedAmount;
    return { date, text, signedAmount, balance };
  });
  return {
    accountId: "5",
    accountName: "Girokonto",
    accountSlug: "girokonto",
    currency: "EUR",
    institutionName: "Musterbank",
    ibanMasked: "•••• 0000",
    captainName: DEMO_CAPTAIN,
    periodStart: "2026-10-01",
    periodEnd: "2026-12-29",
    presentation: "ledger",
    opening,
    closing: balance,
    inflow,
    outflow,
    net: inflow - outflow,
    rows,
    snapshotDiffers: true,
    importedClosingDiffers: false,
    loanPrincipal: null,
  };
}

export function demoClosedRow(
  overrides: Partial<ClosedPositionRow>,
): ClosedPositionRow {
  return {
    id: overrides.symbol ?? "closed",
    symbol: "DEMO",
    name: null,
    accountId: "1",
    accountName: "Hausdepot",
    accountColor: null,
    quantity: 0,
    sharesTotal: 10,
    openDate: null,
    closeDate: "2026-03-16",
    openPrice: null,
    closePrice: null,
    avgCostPerShare: null,
    avgSellPricePerShare: null,
    pnlPerShare: null,
    costBasis: 1_000,
    feesTotal: 9.9,
    tradeTaxTotal: 0,
    proceeds: null,
    realizedPnl: 0,
    realizedPct: null,
    netPnlEur: 0,
    dividendsNetEur: 0,
    dividendTaxTotal: 0,
    dividendYieldPct: null,
    holdingDays: null,
    notes: null,
    ...overrides,
  };
}

const CLOSED: Array<[string, string, number, number, number, number]> = [
  ["NVDA", "2026-02-11", 412, 4_980, 1_190, 62.4],
  ["BAS", "2026-02-24", 730, -1_310, 0, -18.7],
  ["ENR", "2026-03-18", 288, 2_140, 420, 48.9],
  ["PYPL", "2026-04-09", 655, -2_260, 0, -41.2],
  ["RHM", "2026-05-21", 501, 3_620, 806, 71.5],
  ["VNA", "2026-06-15", 390, -640, 0, -9.8],
  ["DTE", "2026-07-08", 840, 910, 118, 21.3],
  ["INTC", "2026-08-27", 212, -480, 0, -14.1],
  ["AIR", "2026-09-17", 365, 1_280, 240, 24.6],
  ["TSLA", "2026-10-06", 98, -350, 0, -7.7],
  ["BMW", "2026-10-28", 455, 415, 40, 8.2],
  ["ADS", "2026-11-19", 178, 690, 96, 15.9],
];

export function demoClosedRows(): ClosedPositionRow[] {
  return CLOSED.map(([symbol, closeDate, holdingDays, gross, tax, pct]) =>
    demoClosedRow({
      id: symbol,
      symbol,
      closeDate,
      holdingDays,
      realizedPnl: gross,
      tradeTaxTotal: tax,
      dividendsNetEur: gross > 1_000 ? 46 : 0,
      netPnlEur: gross - tax - 9.9 + (gross > 1_000 ? 46 : 0),
      realizedPct: pct,
      accountName: holdingDays > 400 ? "Hausdepot" : "Depot B",
    }),
  );
}

export function demoDividendRow(overrides: Partial<DividendRow>): DividendRow {
  const amountEur = overrides.amountEur ?? 100;
  const withholdingTax = overrides.withholdingTax ?? 0;
  return {
    id: `${overrides.symbol}-${overrides.paymentDate}`,
    symbol: "DEMO",
    name: null,
    accountId: "1",
    accountName: "Hausdepot",
    accountColor: null,
    paymentDate: "2026-05-04",
    amount: amountEur,
    currency: "EUR",
    netEur: amountEur - withholdingTax,
    notes: null,
    source: "logbook",
    ...overrides,
    amountEur,
    withholdingTax,
  };
}

const DIVIDENDS: Array<[string, string, number, number]> = [
  ["VWCE", "2026-01-14", 0, 0],
  ["MSFT", "2026-03-12", 74.4, 11.16],
  ["NOVO-B", "2026-03-27", 312, 84.24],
  ["NESN", "2026-04-22", 318.5, 111.48],
  ["MUV2", "2026-05-04", 440, 116.05],
  ["ALV", "2026-05-12", 1_694, 446.79],
  ["ASML", "2026-05-13", 54.9, 8.24],
  ["SAP", "2026-05-20", 329, 86.77],
  ["MSFT", "2026-06-11", 74.4, 11.16],
  ["SHEL", "2026-06-24", 72.8, 0],
  ["NOVO-B", "2026-08-19", 118.4, 31.97],
  ["MSFT", "2026-09-10", 76.1, 11.42],
  ["SHEL", "2026-09-23", 73.5, 0],
  ["ASML", "2026-11-12", 28.8, 4.32],
  ["MSFT", "2026-12-10", 79.2, 11.88],
  ["SHEL", "2026-12-18", 74.2, 0],
];

export function demoDividendRows(): DividendRow[] {
  return DIVIDENDS.filter(([, , gross]) => gross > 0).map(
    ([symbol, paymentDate, amountEur, withholdingTax]) =>
      demoDividendRow({ symbol, paymentDate, amountEur, withholdingTax }),
  );
}

export function demoRealizedYears(): RealizedYearSummary[] {
  const rows: Array<[number, number, number, number, number, number, number]> =
    [
      [2022, 9, -1_860, -1_995, -6.4, 3, 6],
      [2023, 14, 3_240, 2_410, 8.1, 9, 5],
      [2024, 11, 5_120, 3_905, 12.6, 8, 3],
      [2025, 17, -720, -910, -1.4, 8, 9],
      [2026, 12, 8_995, 6_060, 14.8, 7, 5],
    ];
  return rows.map(([year, count, gross, net, grossPct, winners, losers]) => ({
    year,
    count,
    totalGrossPnl: gross,
    totalNetPnl: net,
    grossPct,
    netPct: (net / gross) * grossPct,
    winners,
    losers,
    avgHoldingDays: 260 + (year - 2022) * 38,
  }));
}

export function demoRealizedTotals(
  years: RealizedYearSummary[],
): RealizedReportTotals {
  const latest = [...years].sort((a, b) => b.year - a.year)[0];
  const sum = (pick: (row: RealizedYearSummary) => number) =>
    years.reduce((total, row) => total + pick(row), 0);
  return {
    allTimeGrossPnl: sum((row) => row.totalGrossPnl),
    allTimeNetPnl: sum((row) => row.totalNetPnl),
    allTimeGrossPct: 6.9,
    allTimeNetPct: 4.4,
    ytdYear: latest?.year ?? 2026,
    ytdGrossPnl: latest?.totalGrossPnl ?? 0,
    ytdNetPnl: latest?.totalNetPnl ?? 0,
    ytdGrossPct: latest?.grossPct ?? null,
    ytdNetPct: latest?.netPct ?? null,
    yearCount: years.length,
    sellCount: sum((row) => row.count),
  };
}

export function demoYearEndRows(): YearEndAumRow[] {
  const rows: Array<[number, number, number, number, number | null]> = [
    [2020, 96_400, 9_800, 21_300, null],
    [2021, 141_200, 22_600, 18_900, 1_150],
    [2022, 128_700, 10_900, 24_400, null],
    [2023, 176_300, 19_700, 22_100, 860],
    [2024, 231_500, 34_900, 25_600, null],
    [2025, 268_900, 31_200, 24_300, 1_420],
  ];
  let previous: number | null = null;
  return rows.map(([year, stocks, btc, cash, refund]) => {
    const totalAum = stocks + btc + cash;
    const yoyChange: number | null =
      previous == null ? null : totalAum - previous;
    const row: YearEndAumRow = {
      year,
      asOfDate: year === 2021 ? "2021-12-30" : `${year}-12-31`,
      totalAum,
      stocksEur: stocks,
      btcEur: btc,
      cashEur: cash,
      taxRefundEur: refund,
      btcWeightPct: (btc / totalAum) * 100,
      notes: null,
      confirmedAt: `${year + 1}-01-04T10:00:00.000Z`,
      updatedAt: `${year + 1}-01-04T10:00:00.000Z`,
      yoyChange,
      yoyChangePct:
        previous == null || yoyChange == null
          ? null
          : (yoyChange / previous) * 100,
      isExactDec31: year !== 2021,
    };
    previous = totalAum;
    return row;
  });
}

export function demoYearEndSummary(rows: YearEndAumRow[]): YearEndAumSummary {
  const first = rows[0];
  const last = rows[rows.length - 1];
  const ranked = rows
    .filter((row) => row.yoyChangePct != null)
    .sort((a, b) => (b.yoyChangePct ?? 0) - (a.yoyChangePct ?? 0));
  const growth = first && last ? last.totalAum - first.totalAum : null;
  return {
    latestYear: last?.year ?? null,
    latestAum: last?.totalAum ?? null,
    allTimeGrowthEur: growth,
    allTimeGrowthPct:
      growth != null && first ? (growth / first.totalAum) * 100 : null,
    bestYear: ranked[0]?.year ?? null,
    bestYoyPct: ranked[0]?.yoyChangePct ?? null,
    worstYear: ranked[ranked.length - 1]?.year ?? null,
    worstYoyPct: ranked[ranked.length - 1]?.yoyChangePct ?? null,
    lastUpdatedAt: null,
  };
}

type BudgetSeed = [
  category: string,
  flow: BudgetEntryRow["flow"],
  kind: BudgetEntryRow["entryKind"],
  planned: number,
  actual: number,
];

const BUDGET: BudgetSeed[] = [
  ["Salary — Full-time", "income", "fixed", 4_280, 4_436],
  ["Government Benefits", "income", "fixed", 510, 510],
  ["Dividends & Interest", "income", "variable", 210, 232],
  ["Rent", "expense", "fixed", 1_420, 1_420],
  ["Groceries", "expense", "variable", 620, 688],
  ["Utilities", "expense", "fixed", 195, 186],
  ["Childcare & School", "expense", "fixed", 260, 244],
  ["Transport", "expense", "variable", 180, 231],
  ["Insurance", "expense", "fixed", 165, 165],
  ["Restaurants", "expense", "variable", 150, 118],
  ["Entertainment & Sport", "expense", "variable", 120, 134],
  ["Subscriptions", "expense", "fixed", 48, 52],
  ["Health & Medical", "expense", "variable", 60, 41],
];

/** One year of plan and actuals; December has a bonus, July a holiday. */
export function demoBudgetRows(year = 2026, monthsLogged = 12) {
  const rows: BudgetEntryRow[] = [];
  const add = (
    month: number,
    category: string,
    flow: BudgetEntryRow["flow"],
    entryKind: BudgetEntryRow["entryKind"],
    planned: number,
    actual: number,
  ) => {
    rows.push({
      id: `${category}-${month}`,
      year,
      month,
      category,
      flow,
      entryKind,
      recurrence: entryKind === "one_time" ? null : "monthly",
      planned,
      actual,
      variance: actual - planned,
      notes: null,
    });
  };
  for (let month = 1; month <= 12; month++) {
    for (const [category, flow, kind, planned, actual] of BUDGET) {
      const wobble = kind === "variable" ? 1 + ((month * 7) % 5) / 20 - 0.1 : 1;
      add(
        month,
        category,
        flow,
        kind,
        planned,
        month <= monthsLogged ? Math.round(actual * wobble) : 0,
      );
    }
  }
  add(7, "Traveling", "expense", "one_time", 2_600, 2_840);
  add(12, "Gifts & Events", "expense", "one_time", 450, 392);
  return rows;
}

export function demoCategoryLabels(
  messages: unknown,
  rows: BudgetEntryRow[],
): Record<string, string> {
  const labels: Record<string, string> = {};
  for (const row of rows) {
    const key = budgetCategoryMessageKey(row.category);
    labels[row.category] = key
      ? demoMessage(messages, `budget.categories.${key}`)
      : row.category;
  }
  return labels;
}

export function demoTypeLabels(messages: unknown): Record<string, string> {
  const types = demoMessageGroup(messages, "accounts.types");
  return Object.fromEntries(
    ACCOUNT_TYPE_VALUES.map((value) => [
      value,
      types[value.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase())] ??
        value,
    ]),
  );
}

export function demoSnapshotInput(
  locale: CaptainLocale,
  messages: unknown,
): HouseholdSnapshotExportInput {
  const category = (key: string) =>
    demoMessage(messages, `budget.categories.${key}`);
  const nets = [
    1_140, 980, 1_310, 760, 1_205, 890, -1_820, 1_160, 1_040, 1_265, 735, 2_390,
  ];
  const monthName = new Intl.DateTimeFormat(locale, { month: "short" });
  return {
    locale,
    focus: "unified",
    hasPortfolio: true,
    hasHousehold: true,
    householdName: DEMO_CAPTAIN,
    generatedAt: DEMO_GENERATED_AT,
    year: 2026,
    month: 12,
    monthLabel: "Dec",
    totalAum: 372_727,
    dayChange: 1_284,
    dayChangePct: 0.35,
    cashOnHand: 26_700,
    cashCurrencies: ["EUR"],
    cashAsOfDate: "2026-12-28",
    envelopeAvailable: 1_240,
    incomeActual: 6_892,
    incomePlanned: 6_870,
    expenseActual: 4_502,
    expensePlanned: 4_718,
    netActual: 2_390,
    topExpenseCategory: category("rent"),
    topExpenseActual: 1_420,
    monthOverMonthChip: null,
    monthOverMonthAmount: 640,
    highlights: [],
    encouragementLine: null,
    treasury: {
      cashValue: 26_700,
      btcValue: 36_400,
      equitiesValue: 309_627,
      cashPct: 7.16,
      btcPct: 9.77,
      equitiesPct: 83.07,
    },
    trend: {
      values: [
        361_900, 362_400, 360_800, 359_700, 361_100, 363_500, 365_200, 364_600,
        366_900, 368_300, 367_100, 369_400, 370_800, 371_443, 372_727,
      ],
      trendPct: 2.99,
      trendDirection: "up",
    },
    openPnl: 66_072,
    openPnlPct: 27.1,
    realizedYtdPnl: 6_060,
    realizedYtdPct: 9.9,
    positionCount: 10,
    allocationHoldings: [
      ...HOLDINGS.slice(0, 6).map(([symbol, name, , , value]) => ({
        symbol,
        name,
        value,
        pct: (value / 372_727) * 100,
        kind: "holding" as const,
      })),
      { symbol: "BTC", name: null, value: 36_400, pct: 9.77, kind: "btc" },
      { symbol: "EUR", name: null, value: 26_700, pct: 7.16, kind: "cash" },
    ],
    topSpendCategories: [
      { category: category("rent"), actual: 1_420 },
      { category: category("groceries"), actual: 712 },
      { category: category("giftsEvents"), actual: 392 },
      { category: category("transport"), actual: 254 },
      { category: category("childcareSchool"), actual: 244 },
    ],
    cashflowYtd: {
      incomeActual: 66_210,
      expenseActual: 55_155,
      netActual: 11_055,
      expensePlanned: 53_580,
      expenseSpentPct: 102.9,
    },
    contractsCommittedMonthly: 2_088,
    recentActivity: [
      { title: "Übertrag Tagesgeld", date: "2026-12-22", amount: -1_500 },
      { title: "Bahnfahrt Familie", date: "2026-12-18", amount: -212 },
      { title: "Kindergeld", date: "2026-12-15", amount: 510 },
      { title: "Supermarkt am Platz", date: "2026-12-12", amount: -164 },
      { title: "Geschenke", date: "2026-12-05", amount: -319 },
    ].map((row) => ({ ...row, kind: "actuals" as const })),
    dayDriverSymbols: ["MSFT", "SAP"],
    marketAsOf: "2026-12-28",
    cashflowTrend: nets.map((netActual, index) => ({
      label: monthName.format(new Date(2026, index, 1)),
      netActual,
    })),
  };
}

export function demoStocks(): StockIntelligenceResult[] {
  const base = {
    summaryMarkdown: "",
    crowdPsychology: "",
    momentumSummary: "",
    macroOverlay: "",
    modelId: "demo",
    source: "local" as const,
  };
  return [
    {
      ...base,
      symbol: "MSFT",
      verdict: "buy",
      confidencePct: 71,
      headline: "**Cloud growth** carries the valuation for now",
      summaryMarkdown:
        "### Summary\n\nRevenue in the cloud segment grows faster than cost. The **margin** stays stable.\n\n- Order book is at a high\n- Valuation is above the five-year average",
      keyReasons: [
        "Cloud revenue grows faster than the group",
        "Free cash flow covers dividend and buybacks",
        "Low net debt",
      ],
      risks: ["High capital spending on data centres", "Currency risk (USD)"],
      riskRewardRatio: "2.1 : 1",
      suggestedPositionPct: 8,
      sentimentScore: 64,
      simulateTradeType: "buy",
    },
    {
      ...base,
      symbol: "NOVO-B",
      verdict: "hold",
      confidencePct: 55,
      headline: "Growth is slowing, the price already reflects much of it",
      summaryMarkdown:
        "Competition in the main market increases. `Pipeline` news is due in spring.",
      keyReasons: [
        "Leading position in diabetes care",
        "High return on capital",
      ],
      risks: ["Price pressure in the United States"],
      riskRewardRatio: "1.3 : 1",
      suggestedPositionPct: 4,
      sentimentScore: 48,
      simulateTradeType: "hold",
    },
  ];
}

/** Realised result per symbol, best first. */
export function demoRealizedBreakdown(): { symbol: string; net: number }[] {
  return [
    { symbol: "NVDA", net: 4_820 },
    { symbol: "SAP", net: 2_140 },
    { symbol: "VWCE", net: 960 },
    { symbol: "BAYN", net: -1_310 },
    { symbol: "PYPL", net: -2_050 },
  ];
}

export type PdfPageText = { text: string; minSize: number };

/**
 * Reads the text of every page the way a viewer copies it: glyph codes go
 * through each font's ToUnicode table. A glyph the font lacks comes back as
 * U+FFFD, so tests notice missing Greek, Cyrillic, Polish or Δ letters.
 */
export async function readPdfText(blob: Blob): Promise<PdfPageText[]> {
  const raw = Buffer.from(await blob.arrayBuffer());
  const latin = raw.toString("latin1");
  const bodies = new Map<string, string>();
  for (const match of latin.matchAll(/(?:^|\n)(\d+) 0 obj\n/g)) {
    const start = match.index + match[0].length;
    bodies.set(
      match[1] ?? "",
      latin.slice(start, latin.indexOf("\nendobj", start)),
    );
  }
  const stream = (id: string): string => {
    const body = bodies.get(id) ?? "";
    const at = body.indexOf("stream\n");
    const length = Number(/\/Length (\d+)/.exec(body)?.[1] ?? 0);
    const data = Buffer.from(body.slice(at + 7, at + 7 + length), "latin1");
    return (body.includes("/FlateDecode") ? inflateSync(data) : data).toString(
      "latin1",
    );
  };

  const glyphs = new Map<string, Map<string, string>>();
  const fontDict = /\/Font <<\n([\s\S]*?)>>/.exec(latin)?.[1] ?? "";
  for (const [, name = "", id = ""] of fontDict.matchAll(
    /\/(F\d+) (\d+) 0 R/g,
  )) {
    const unicode = /\/ToUnicode (\d+) 0 R/.exec(bodies.get(id) ?? "")?.[1];
    if (!unicode) continue;
    const map = new Map<string, string>();
    for (const [, code = "", char = ""] of stream(unicode).matchAll(
      /<([0-9a-f]{4})><([0-9a-f]{4,})>/gi,
    )) {
      map.set(
        code.toLowerCase(),
        String.fromCharCode(
          ...(char.match(/.{4}/g) ?? []).map((unit) =>
            Number.parseInt(unit, 16),
          ),
        ),
      );
    }
    glyphs.set(name, map);
  }

  const pages: PdfPageText[] = [];
  for (const body of bodies.values()) {
    const contents = /\/Type \/Page\n[\s\S]*\/Contents (\d+) 0 R/.exec(
      body,
    )?.[1];
    if (!contents) continue;
    let font = new Map<string, string>();
    let minSize = Number.POSITIVE_INFINITY;
    const parts: string[] = [];
    for (const token of stream(contents).matchAll(
      /\/(F\d+) ([\d.]+) Tf|<([0-9a-f]+)> Tj/gi,
    )) {
      if (token[1]) {
        font = glyphs.get(token[1]) ?? new Map();
        minSize = Math.min(minSize, Number(token[2]));
        continue;
      }
      parts.push(
        (token[3]?.match(/.{4}/g) ?? [])
          .map((code) =>
            code === "0000"
              ? "\uFFFD"
              : (font.get(code.toLowerCase()) ?? "\uFFFD"),
          )
          .join(""),
      );
    }
    pages.push({ text: parts.join("\n").replaceAll("\u00A0", " "), minSize });
  }
  return pages;
}

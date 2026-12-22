import type {
  BridgeAllocationSlice,
  BridgeHeatmapCell,
  BridgeKpiData,
} from "@/lib/captain/bridge/bridge-shared";
import { CAPTAIN_BTC_ORANGE } from "@/lib/captain/core/chart-colors-shared";

/** Illustrative Bridge data for welcome/auth marketing — always matches live UI components. */

/** ~8× smaller than a large household portfolio — reads well in marketing previews. */
export const BRIDGE_MARKETING_DEMO_AUM = 231_000;

export const BRIDGE_MARKETING_DEMO_KPI: BridgeKpiData = {
  baseCurrency: "EUR",
  totalAum: BRIDGE_MARKETING_DEMO_AUM,
  dayChange: 1_560,
  dayChangePct: 0.68,
  btcWeightPct: 28.4,
  momentumAvg: 62,
  positionCount: 24,
  /** Illustrative day drivers under day change (live Bridge uses contribution rank). */
  dayDrivers: {
    symbols: ["NVDA", "BTC", "AAPL"],
    items: [
      { symbol: "NVDA", href: "/fleet?highlight=NVDA" },
      { symbol: "BTC", href: "/fleet?highlight=BTC" },
      { symbol: "AAPL", href: "/fleet?highlight=AAPL" },
    ],
    href: "/fleet?highlight=NVDA",
  },
  /** Open book vs cost — Unrealisiert P&L KPI. */
  openPnl: 18_400,
  openPnlPct: 8.7,
  /** Realized report — YTD net primary, all-time footer. */
  realizedYtdPnl: 4_200,
  realizedYtdPct: 6.4,
  realizedYtdYear: 2026,
  realizedAllTimePnl: 31_500,
  realizedAllTimePct: 12.1,
  realizedSellCount: 18,
  treasury: {
    totalAum: BRIDGE_MARKETING_DEMO_AUM,
    equitiesValue: 132_000,
    equitiesPct: 57.1,
    cashValue: 33_600,
    cashPct: 14.6,
    btcValue: 65_500,
    btcPct: 28.4,
    xbtValue: 0,
    xbtPct: 0,
    debtValue: 0,
    /** Mixed cash currencies — marketing proof for multi-currency treasury. */
    cashCurrencies: ["EUR", "USD"],
    cashAsOfDate: "2026-03-31",
  },
};

/** Klassen demo — equity rolls US+EU listing; cash is one Bargeld bucket. */
export const BRIDGE_MARKETING_DEMO_ALLOCATION: BridgeAllocationSlice[] = [
  {
    key: "equity",
    label: "Equities",
    value: 131_900,
    pct: 57.1,
    fill: "hsl(217 72% 52%)",
  },
  {
    key: "bitcoin",
    label: "Bitcoin",
    value: 65_500,
    pct: 28.4,
    fill: CAPTAIN_BTC_ORANGE,
  },
  {
    key: "cash",
    label: "Cash",
    value: 33_600,
    pct: 14.6,
    fill: "hsl(215 16% 52%)",
  },
];

export const BRIDGE_MARKETING_DEMO_HEATMAP: BridgeHeatmapCell[] = [
  {
    id: "demo-btc",
    accountId: "demo",
    symbol: "BTC",
    score: 74,
    marketValue: 65_500,
    weightPct: 28.4,
  },
  {
    id: "demo-nvda",
    accountId: "demo",
    symbol: "NVDA",
    score: 72,
    marketValue: 23_300,
    weightPct: 10.1,
  },
  {
    id: "demo-asml",
    accountId: "demo",
    symbol: "ASML",
    score: 68,
    marketValue: 17_850,
    weightPct: 7.7,
  },
  {
    id: "demo-sap",
    accountId: "demo",
    symbol: "SAP",
    score: 61,
    marketValue: 14_800,
    weightPct: 6.4,
  },
  {
    id: "demo-vuaa",
    accountId: "demo",
    symbol: "VUAA",
    score: 58,
    marketValue: 12_100,
    weightPct: 5.2,
  },
  {
    id: "demo-adyen",
    accountId: "demo",
    symbol: "ADYEN",
    score: 55,
    marketValue: 9_300,
    weightPct: 4.0,
  },
  {
    id: "demo-sie",
    accountId: "demo",
    symbol: "SIE",
    score: 52,
    marketValue: 7_300,
    weightPct: 3.2,
  },
  {
    id: "demo-zal",
    accountId: "demo",
    symbol: "ZAL",
    score: 48,
    marketValue: 5_200,
    weightPct: 2.3,
  },
];

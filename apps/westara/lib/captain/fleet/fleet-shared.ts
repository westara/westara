/** Client-safe fleet types — no database imports. */

import { preciousMetalClassFromInstrument } from "@/lib/captain/bridge/precious-metal-class-shared";
import {
  displayCfdBookSymbol,
  isBtcSymbol,
} from "@/lib/captain/bridge/treasury-shared";
import { foldEuropeanLetters } from "@/lib/captain/core/european-letters-shared";
import { formatInstrumentIdsLine } from "@/lib/captain/core/identity-shared";
import type { FleetReconcile } from "@/lib/captain/fleet/fleet-reconcile-shared";
import { classifyHoldingBucket } from "@/lib/captain/holdings/holding-bucket-shared";
import {
  isLogbookCashSymbol,
  normalizePricingTicker,
  overlayLastPriceNative,
  type PriceFeedStatus,
  type SavedInstrumentMark,
} from "@/lib/captain/pricing/instrument-shared";
import { isXbtForkSymbol } from "@/lib/captain/pricing/xbt-live-shared";

export type { FleetReconcile } from "@/lib/captain/fleet/fleet-reconcile-shared";

import {
  displayFleetHoldingNotes,
  type FleetConsolidationHint,
} from "@/lib/captain/fleet/fleet-consolidation-shared";

export type { FleetConsolidationHint };

export type FleetMomentum = {
  score: number | null;
  signal: "strong" | "neutral" | "weak" | null;
  rsi14: number | null;
  macd: number | null;
  macdSignal: number | null;
  strength52w: number | null;
};

export type FleetRow = {
  id: string;
  symbol: string;
  name: string | null;
  accountId: string;
  accountName: string;
  /** Host account type (credit_card → treasury debt sleeve). */
  accountType?: string | null;
  accountColor: string | null;
  /**
   * True when a Bitcoin watch-only (zpub) connection exists for this account.
   * Fleet → BTC wallet column shows the calm connected icon mark.
   */
  hasBtcWatchConnection?: boolean;
  ownerLabel: string | null;
  assetClass: string;
  currency: string;
  fxRate?: number;
  marketValueNative?: number | null;
  lastPriceNative?: number | null;
  quantity: number;
  avgCost: number | null;
  costBasis: number | null;
  /**
   * Portfolio-base cost (amountEur path). Used for FX enrichment before the
   * display costBasis field is overwritten with base-currency values.
   */
  costBasisBase?: number | null;
  lastPrice: number | null;
  marketValue: number | null;
  unrealizedPnl: number | null;
  unrealizedPct: number | null;
  /** Per-share unrealized P&L (last price − avg cost). % is unrealizedPct. */
  sharePnl: number | null;
  /** Latest buy transaction date for this account + symbol. */
  lastPurchaseDate: string | null;
  /** Intraday share price change % from price_cache. */
  dayChangePct: number | null;
  /** When the listing last traded, per the vendor (ISO). Goes with dayChangePct. */
  marketTime?: string | null;
  weightPct: number | null;
  sector: string | null;
  roic: number | null;
  ev: number | null;
  ebitda: number | null;
  notes: string | null;
  momentum: FleetMomentum;
  /** Last ~6 months of daily closes for mini chart (Focus + All columns). */
  sparklineCloses: number[];
  /** ISO bar dates aligned with `sparklineCloses` (oldest → newest). */
  sparklineDates?: string[];
  pricingTicker: string | null;
  instrumentIsin: string | null;
  instrumentWkn: string | null;
  /** statement = report NAV. Absent means a live listing. */
  quoteMode?: "market" | "statement";
  /** Report date for a statement fund. */
  statementAsOf?: string | null;
  priceFeedStatus: PriceFeedStatus;
  /** Coin with no verified price feed: last value kept, label "price unavailable". */
  priceUnavailable?: boolean;
  priceUpdatedAt: string | null;
  /** Logbook vs projected quantity — should match after logbook-first rebuild. */
  reconcile?: FleetReconcile;
  /** Prior depots whose events were merged onto this position's account. */
  consolidation?: FleetConsolidationHint | null;
};

export type FleetAccount = {
  id: string;
  name: string;
  color: string | null;
  accountType: string;
  /** Account native / statement currency (cash multi-fiat, depot book). */
  nativeCurrency?: string | null;
  /** `btc_wallet` chain (`bitcoin` | `xbt`). Blank is SHA-256. */
  network?: string | null;
  ownerLabel: string | null;
  /** Optional identity for pickers / multi-account disambiguation. */
  institutionName?: string | null;
  ibanLast4?: string | null;
  /** Null means guess. Absent on older callers. */
  savingsAccount?: boolean | null;
  /** End-value depot. The statement sheet lists these only. */
  statementBook?: boolean;
  /** The cash wallet. It lives on /cash, never in Activity. */
  isPortemonnaie?: boolean;
  institutionLogoUrl?: string | null;
  connectionStatus?: string | null;
  hasBankLink?: boolean;
  hasEtoroConnect?: boolean;
  hasWealthapiConnect?: boolean;
  hasIbkrConnect?: boolean;
  hasBtcWatchConnection?: boolean;
};

export type FleetTotals = {
  marketValue: number;
  costBasis: number;
  unrealizedPnl: number;
  count: number;
};

export type FleetViewMode =
  | "all"
  | "equities"
  | "cash"
  | "btc"
  | "xbt"
  | "statement";

const FLEET_VIEW_MODES = new Set<FleetViewMode>([
  "all",
  "equities",
  "cash",
  "btc",
  "xbt",
  "statement",
]);

/** Captain-facing names. SHA-256 is Bitcoin BTC. BLAKE2b is Bitcoin XBT. */
export const FLEET_BITCOIN_BTC_TITLE = "Bitcoin BTC";
export const FLEET_BITCOIN_XBT_TITLE = "Bitcoin XBT";

/**
 * Sleeve title for the coins that are actually in the book.
 * One coin keeps its name. Both share Bitcoin.
 */
export function fleetBitcoinSleeveTitle(input: {
  hasBtc: boolean;
  hasXbt: boolean;
  btc: string;
  xbt: string;
  both: string;
}): string {
  if (input.hasBtc && input.hasXbt) return input.both;
  if (input.hasXbt) return input.xbt;
  return input.btc;
}

/** Bitcoin BTC for SHA-256 books, Bitcoin XBT for the BLAKE2b book. */
export function fleetBitcoinCoinTitle(symbol: string): string | null {
  if (isXbtForkSymbol(symbol)) return FLEET_BITCOIN_XBT_TITLE;
  if (isBtcSymbol(symbol)) return FLEET_BITCOIN_BTC_TITLE;
  return null;
}

/** Tickers and the old star label are not captain nicknames. */
const BITCOIN_BOOK_LABELS = new Set([
  "BTC",
  "XBT",
  "BITCOIN",
  "BTCB2",
  "BIP110",
  "XBT*",
]);

/** A stored ticker or the old star label is not a captain nickname. */
function bitcoinNameIsBookLabel(name: string, symbol: string): boolean {
  const upper = name.trim().toUpperCase();
  if (!upper || BITCOIN_BOOK_LABELS.has(upper)) return true;
  const display = displayCfdBookSymbol(symbol).trim().toUpperCase();
  const book = symbol.trim().toUpperCase();
  return upper === display || upper === book;
}

/**
 * Quantity line for the Bitcoin sleeve. The two coins stay separate.
 * Empty when neither book has a positive quantity.
 */
export function fleetBitcoinQuantityCaption(
  rows: readonly { symbol: string; quantity: number | null }[],
  formatQty: (quantity: number) => string,
): string | undefined {
  let btc = 0;
  let xbt = 0;
  for (const row of rows) {
    const qty = row.quantity ?? 0;
    if (!(qty > 0)) continue;
    if (isXbtForkSymbol(row.symbol)) xbt += qty;
    else if (isBtcSymbol(row.symbol)) btc += qty;
  }
  const parts: string[] = [];
  if (btc > 0) parts.push(`${formatQty(btc)} ${FLEET_BITCOIN_BTC_TITLE}`);
  if (xbt > 0) parts.push(`${formatQty(xbt)} ${FLEET_BITCOIN_XBT_TITLE}`);
  return parts.length > 0 ? parts.join(" · ") : undefined;
}

/** Resolve Fleet segment from URL search params and optional highlight symbol. */
export function parseFleetViewMode(
  search: URLSearchParams | string,
  highlightSymbol?: string,
): FleetViewMode {
  const params =
    typeof search === "string" ? new URLSearchParams(search) : search;
  const fromView = params.get("view");
  // Older links used a separate sleeve. Both coins open Bitcoin.
  if (fromView === "xbt") return "btc";
  if (fromView && FLEET_VIEW_MODES.has(fromView as FleetViewMode)) {
    return fromView as FleetViewMode;
  }
  if (!highlightSymbol?.trim()) return "all";
  const normalized = highlightSymbol.trim().toUpperCase();
  if (normalized && isLogbookCashSymbol(normalized)) return "cash";
  if (normalized && (isXbtForkSymbol(normalized) || isBtcSymbol(normalized))) {
    return "btc";
  }
  return normalized ? "equities" : "all";
}

export type FleetSleeveTab = Exclude<FleetViewMode, "all">;

/**
 * Which sleeve tab is open. An explicit sleeve wins when it still has
 * positions. `all` (and a view whose sleeve is absent) lands on the first
 * sleeve that has positions: equities, then cash, then Bitcoin.
 * Bitcoin XBT shares the Bitcoin sleeve. A saved `xbt` view opens Bitcoin.
 */
export function resolveFleetSleeveTab(
  viewMode: FleetViewMode,
  present: Partial<Record<FleetSleeveTab, boolean>>,
): FleetSleeveTab {
  const requested: FleetViewMode = viewMode === "xbt" ? "btc" : viewMode;
  const has = (tab: FleetSleeveTab) =>
    tab === "btc"
      ? present.btc === true || present.xbt === true
      : present[tab] === true;
  if (requested !== "all" && has(requested)) return requested;
  if (has("equities")) return "equities";
  if (has("cash")) return "cash";
  if (has("btc")) return "btc";
  if (has("statement")) return "statement";
  if (
    requested === "cash" ||
    requested === "btc" ||
    requested === "equities" ||
    requested === "statement"
  ) {
    return requested;
  }
  return "equities";
}

/** `?needsFeed=1` (or true/yes) — filter equities that need price feed attention. */
export function parseFleetNeedsFeedFromParams(
  search: URLSearchParams | string | { needsFeed?: string | null },
): boolean {
  const raw =
    typeof search === "string"
      ? new URLSearchParams(search).get("needsFeed")
      : search instanceof URLSearchParams
        ? search.get("needsFeed")
        : (search.needsFeed ?? null);
  const value = raw?.trim().toLowerCase() ?? "";
  return value === "1" || value === "true" || value === "yes";
}

/** `?metal=1` (or true/yes) — quoted precious-metal certificates in equities. */
export function parseFleetPreciousMetalFromParams(
  search: URLSearchParams | string | { metal?: string | null },
): boolean {
  const raw =
    typeof search === "string"
      ? new URLSearchParams(search).get("metal")
      : search instanceof URLSearchParams
        ? search.get("metal")
        : (search.metal ?? null);
  const value = raw?.trim().toLowerCase() ?? "";
  return value === "1" || value === "true" || value === "yes";
}

/** Quoted certificate / ETC. Physical coins and bars are not fleet rows. */
export function isFleetPreciousMetalRow(row: {
  assetClass: string;
  instrumentIsin?: string | null;
  name?: string | null;
  symbol?: string | null;
}): boolean {
  return (
    preciousMetalClassFromInstrument({
      isin: row.instrumentIsin,
      name: row.name,
      assetClass: row.assetClass,
      symbol: row.symbol,
    }) != null
  );
}

export function countFleetPreciousMetalRows(
  rows: readonly {
    assetClass: string;
    instrumentIsin?: string | null;
    name?: string | null;
    symbol?: string | null;
  }[],
): number {
  return rows.reduce(
    (count, row) => count + (isFleetPreciousMetalRow(row) ? 1 : 0),
    0,
  );
}

export const FLEET_VIEW_MODE_OPTIONS: {
  value: FleetViewMode;
  label: string;
  shortcut: string;
}[] = [
  { value: "all", label: "All", shortcut: "⌘⇧1" },
  { value: "equities", label: "Equities", shortcut: "⌘⇧2" },
  { value: "cash", label: "Cash", shortcut: "⌘⇧3" },
  { value: "btc", label: "Bitcoin BTC", shortcut: "⌘⇧4" },
  { value: "xbt", label: "Bitcoin XBT", shortcut: "⌘⇧5" },
  { value: "statement", label: "Fonds", shortcut: "⌘⇧6" },
];

export type PartitionedFleetRows = {
  cash: FleetRow[];
  btc: FleetRow[];
  /** BLAKE2b XBT (`BTCB2`). Empty when the book has none. */
  xbt: FleetRow[];
  equities: FleetRow[];
  /** Report-priced funds. Not a live listing sleeve. */
  statement: FleetRow[];
};

/** Split holdings into cash, Bitcoin, XBT, equity, and report-fund buckets. */
export function partitionFleetRows(rows: FleetRow[]): PartitionedFleetRows {
  const cash: FleetRow[] = [];
  const btc: FleetRow[] = [];
  const xbt: FleetRow[] = [];
  const equities: FleetRow[] = [];
  const statement: FleetRow[] = [];

  for (const row of rows) {
    if (row.quoteMode === "statement") {
      statement.push(row);
      continue;
    }
    const bucket = classifyHoldingBucket(row);
    if (bucket === "cash") {
      cash.push(row);
    } else if (isBtcSymbol(row.symbol)) {
      btc.push(row);
    } else if (isXbtForkSymbol(row.symbol)) {
      xbt.push(row);
    } else {
      // debt + other + securities — cards leave the cash tab
      equities.push(row);
    }
  }

  return { cash, btc, xbt, equities, statement };
}

export function isFleetCashRow(row: {
  assetClass: string;
  symbol?: string | null;
  accountType?: string | null;
}): boolean {
  return classifyHoldingBucket(row) === "cash";
}

/**
 * Logbook types that update a cash balance ledger.
 * Used for Fleet cash “Date” / Bridge cash as-of (not equity last-buy only).
 */
export const CASH_ACTIVITY_TRANSACTION_TYPES = [
  "opening_balance",
  "transfer_in",
  "transfer_out",
  "buy",
  "sell",
] as const;

/**
 * Position as-of for Fleet date column + Bridge cash as-of:
 * cash → latest cash activity; equities/BTC → last buy.
 */
export function resolveFleetRowAsOfDate(input: {
  assetClass: string;
  lastBuyDate: string | null | undefined;
  lastCashActivityDate: string | null | undefined;
}): string | null {
  if (input.assetClass === "cash") {
    return (
      input.lastCashActivityDate?.trim() || input.lastBuyDate?.trim() || null
    );
  }
  return input.lastBuyDate?.trim() || null;
}

export function fleetPositionTitle(
  row: Pick<FleetRow, "symbol" | "name">,
): string {
  const coin = fleetBitcoinCoinTitle(row.symbol);
  const name = row.name?.trim() ?? "";
  if (coin && bitcoinNameIsBookLabel(name, row.symbol)) return coin;
  return name || row.symbol;
}

/** SHA-256 Bitcoin (BTC, XBT, BITCOIN) or BLAKE2b (BTCB2). Null for other books. */
export function fleetBitcoinChainLabel(
  symbol: string,
): "SHA-256" | "BLAKE2b" | null {
  if (isXbtForkSymbol(symbol)) return "BLAKE2b";
  if (isBtcSymbol(symbol)) return "SHA-256";
  return null;
}

/**
 * Line under the snapshot ticker. A bitcoin row names Bitcoin BTC or
 * Bitcoin XBT. A nickname stays, with that name after it.
 */
export function fleetPositionSnapshotSubtitle(
  row: Pick<FleetRow, "symbol" | "name">,
): string {
  const display = displayCfdBookSymbol(row.symbol).trim();
  const name = row.name?.trim() ?? "";
  const coin = fleetBitcoinCoinTitle(row.symbol);
  if (coin && bitcoinNameIsBookLabel(name, row.symbol)) return coin;
  if (coin && name) return `${name} · ${coin}`;
  return name || display;
}

/** Apply a nickname to every Fleet row that shares the ticker. */
export function applyHoldingNicknameToFleetRows(
  rows: FleetRow[],
  symbol: string,
  name: string | null,
): FleetRow[] {
  const key = symbol.trim().toUpperCase();
  if (!key) return rows;
  return rows.map((row) =>
    row.symbol.trim().toUpperCase() === key ? { ...row, name } : row,
  );
}

export function fleetCashPositionTitle(
  row: Pick<FleetRow, "symbol" | "name" | "accountName">,
): string {
  const label = row.name?.trim() || row.symbol;
  return `${row.accountName} · ${label}`;
}

/** Subtitle under position title — ticker when distinct from name, Price listing when it differs, then account and sector. */
export function fleetPositionHeaderMeta(
  row: Pick<
    FleetRow,
    "symbol" | "name" | "accountName" | "sector" | "pricingTicker"
  >,
): string {
  const name = row.name?.trim();
  const book = row.symbol.trim().toUpperCase();
  const displayBook = displayCfdBookSymbol(row.symbol);
  const displayBookKey = displayBook.trim().toUpperCase();
  const parts: string[] = [];
  const coin = fleetBitcoinCoinTitle(row.symbol);
  if (
    !coin &&
    name &&
    name.toUpperCase() !== book &&
    name.toUpperCase() !== displayBookKey
  ) {
    parts.push(displayBook);
  }
  const listing = row.pricingTicker?.trim().toUpperCase() || "";
  if (listing && listing !== book && listing !== displayBookKey && !coin) {
    parts.push(listing);
  }
  if (coin) parts.push(coin);
  else {
    const chain = fleetBitcoinChainLabel(row.symbol);
    if (chain) parts.push(chain);
  }
  parts.push(row.accountName);
  const sector = row.sector?.trim();
  if (sector) parts.push(sector);
  return parts.join(" · ");
}

/**
 * Quiet identity line for DE-broker trust: labeled WKN · ISIN when present.
 * See docs/identity-glossary.md — show both with labels when both exist.
 */
export function fleetInstrumentIdentifierLine(
  row: Pick<FleetRow, "instrumentIsin" | "instrumentWkn">,
): string | null {
  return formatInstrumentIdsLine({
    wkn: row.instrumentWkn,
    isin: row.instrumentIsin,
  });
}

export type FleetAvgCostDisplay = {
  /** Avg cost in holding / trade currency (native). */
  primaryValue: number;
  primaryCurrency: string;
  /**
   * Soft base-currency avg when trade currency ≠ portfolio base
   * (cost basis ÷ qty). Null when same currency or missing basis.
   */
  secondaryBaseValue: number | null;
  secondaryBaseCurrency: string | null;
};

/**
 * Position-sheet / table avg cost: native per-share first; optional soft
 * portfolio-base per-share when trade currency ≠ base (`costBasis` ÷ qty).
 * `costBasis` is portfolio-base Einstand total after fleet enrichment.
 */
export function resolveFleetAvgCostDisplay(input: {
  avgCost: number | null;
  currency: string;
  baseCurrency: string;
  costBasis: number | null;
  quantity: number;
}): FleetAvgCostDisplay | null {
  if (input.avgCost == null || !Number.isFinite(input.avgCost)) return null;

  const primaryCurrency = (input.currency.trim().toUpperCase() || "EUR").slice(
    0,
    3,
  );
  const baseCurrency = (input.baseCurrency.trim().toUpperCase() || "EUR").slice(
    0,
    3,
  );

  let secondaryBaseValue: number | null = null;
  let secondaryBaseCurrency: string | null = null;

  if (
    primaryCurrency !== baseCurrency &&
    input.costBasis != null &&
    Number.isFinite(input.costBasis) &&
    input.quantity > 0
  ) {
    secondaryBaseValue = input.costBasis / input.quantity;
    secondaryBaseCurrency = baseCurrency;
  }

  return {
    primaryValue: input.avgCost,
    primaryCurrency,
    secondaryBaseValue,
    secondaryBaseCurrency,
  };
}

export type FleetRowFilterInput = {
  /** @deprecated Prefer accountIds */
  accountId?: string;
  accountIds?: string[];
  search?: string;
  /** Equities-only: omit or `"all"` for no asset-class filter. */
  assetClass?: string;
  /** Equities-only: unresolved or stale price feeds. */
  needsFeedOnly?: boolean;
  /** Equities-only: quoted precious-metal certificates. */
  preciousMetalOnly?: boolean;
};

/** Unresolved or stale listings — same set as the Fleet needs-feed chip. */
export function isFleetRowNeedingFeed(row: {
  priceFeedStatus: PriceFeedStatus;
}): boolean {
  return (
    row.priceFeedStatus === "unresolved" || row.priceFeedStatus === "stale"
  );
}

/**
 * What Letzter Kurs should say.
 * Missing quote replaces the dash. A stale quote keeps the number and adds a word.
 */
export function fleetQuoteAttention(
  status: PriceFeedStatus,
  priceUnavailable?: boolean,
): "missing" | "stale" | null {
  if (priceUnavailable || status === "unresolved") return "missing";
  if (status === "stale") return "stale";
  return null;
}

export function countFleetRowsNeedingFeed(
  rows: Array<{ priceFeedStatus: PriceFeedStatus }>,
): number {
  return rows.reduce(
    (count, row) => (isFleetRowNeedingFeed(row) ? count + 1 : count),
    0,
  );
}

export function resolveFleetAccountIds(
  filters: Pick<FleetRowFilterInput, "accountId" | "accountIds">,
): string[] | undefined {
  if (filters.accountIds?.length) return filters.accountIds;
  if (filters.accountId && filters.accountId !== "all") {
    return [filters.accountId];
  }
  return undefined;
}

/** Account + search filter shared by segmented Fleet tables. */
export function filterFleetRows(
  rows: FleetRow[],
  filters: FleetRowFilterInput,
): FleetRow[] {
  const accountIds = resolveFleetAccountIds(filters);
  const q = foldEuropeanLetters(filters.search?.trim() ?? "");
  const assetClass = filters.assetClass?.trim();
  const needsFeedOnly = filters.needsFeedOnly === true;
  const preciousMetalOnly = filters.preciousMetalOnly === true;

  return rows.filter((row) => {
    if (accountIds?.length && !accountIds.includes(row.accountId)) {
      return false;
    }
    if (assetClass && assetClass !== "all" && row.assetClass !== assetClass) {
      return false;
    }
    if (needsFeedOnly && !isFleetRowNeedingFeed(row)) {
      return false;
    }
    if (preciousMetalOnly && !isFleetPreciousMetalRow(row)) {
      return false;
    }
    if (!q) return true;
    const coin = fleetBitcoinCoinTitle(row.symbol);
    return (
      foldEuropeanLetters(row.symbol).includes(q) ||
      (coin ? foldEuropeanLetters(coin).includes(q) : false) ||
      (row.name ? foldEuropeanLetters(row.name).includes(q) : false) ||
      foldEuropeanLetters(row.accountName).includes(q) ||
      (row.ownerLabel
        ? foldEuropeanLetters(row.ownerLabel).includes(q)
        : false) ||
      (row.sector ? foldEuropeanLetters(row.sector).includes(q) : false) ||
      (displayFleetHoldingNotes(row.notes)
        ? foldEuropeanLetters(
            displayFleetHoldingNotes(row.notes) ?? "",
          ).includes(q)
        : false)
    );
  });
}

export function sumFleetMarketValue(rows: FleetRow[]): number {
  return rows.reduce((sum, row) => sum + (row.marketValue ?? 0), 0);
}

/** Sum position quantities (e.g. total BTC across wallets/exchanges). */
export function sumFleetQuantity(rows: FleetRow[]): number {
  return rows.reduce((sum, row) => sum + (row.quantity ?? 0), 0);
}

export function computeFleetTotals(rows: FleetRow[]): FleetTotals {
  return rows.reduce(
    (acc, row) => ({
      marketValue: acc.marketValue + (row.marketValue ?? 0),
      costBasis: acc.costBasis + (row.costBasis ?? 0),
      unrealizedPnl: acc.unrealizedPnl + (row.unrealizedPnl ?? 0),
      count: acc.count + 1,
    }),
    { marketValue: 0, costBasis: 0, unrealizedPnl: 0, count: 0 },
  );
}

/** Deep link to a fleet position, optionally scoped to an account filter. */
export function buildFleetPositionHref(input: {
  symbol: string;
  accountId?: string;
}): string {
  const params = new URLSearchParams({
    highlight: input.symbol.trim(),
  });
  if (input.accountId) {
    params.set("accountId", input.accountId);
  }
  return `/fleet?${params.toString()}`;
}

export function fleetPnlClass(value: number | null | undefined): string {
  if (value == null || value === 0) return "text-muted-foreground";
  return value > 0
    ? "text-[var(--captain-gold)]"
    : "text-[var(--captain-crimson)]";
}

export function countFleetReconcileDrift(rows: FleetRow[]): number {
  return rows.filter((row) => row.reconcile?.mismatch).length;
}

export function computeMomentumAvg(rows: FleetRow[]): number | null {
  const scored = rows
    .map((r) => r.momentum.score)
    .filter((s): s is number => s != null);
  if (!scored.length) return null;
  return scored.reduce((a, b) => a + b, 0) / scored.length;
}

const FLEET_FEED_STATUS_RANK: Record<PriceFeedStatus, number> = {
  live: 4,
  delayed: 3,
  stale: 2,
  unresolved: 1,
  na: 0,
};

function parseFleetRowTimestamp(value: string | null): number {
  if (!value) return 0;
  const ts = Date.parse(value);
  return Number.isFinite(ts) ? ts : 0;
}

/**
 * Prefer local only when it is strictly fresher on feed health or mark time.
 * Otherwise server wins — including after live-feed ticker saves, so Positionen
 * does not keep a stale “No feed” / zero-price row over the refreshed snapshot.
 */
function shouldPreferLocalFleetRow(local: FleetRow, server: FleetRow): boolean {
  // Report-priced funds are edited directly by the captain (including
  // backdating statementAsOf), so server state must always win over local.
  if (server.quoteMode === "statement" || local.quoteMode === "statement") {
    return false;
  }

  const localFeed = FLEET_FEED_STATUS_RANK[local.priceFeedStatus];
  const serverFeed = FLEET_FEED_STATUS_RANK[server.priceFeedStatus];
  if (localFeed > serverFeed) return true;
  if (serverFeed > localFeed) return false;

  const localPriceTs = parseFleetRowTimestamp(local.priceUpdatedAt);
  const serverPriceTs = parseFleetRowTimestamp(server.priceUpdatedAt);
  if (localPriceTs > serverPriceTs) return true;
  if (serverPriceTs > localPriceTs) return false;

  // Equal feed + mark time: keep a just-saved listing when the holdings
  // snapshot still carries the previous Price listing.
  const localTicker = normalizePricingTicker(local.pricingTicker ?? "");
  const serverTicker = normalizePricingTicker(server.pricingTicker ?? "");
  if (localTicker && localTicker !== serverTicker) return true;

  return false;
}

/**
 * After Price listing save: stamp the listing onto matching fleet rows so the
 * ticker turns connected without waiting for the holdings refresh.
 */
export function applySavedInstrumentToFleetRows(
  rows: FleetRow[],
  instrument: {
    symbol: string;
    assetClass: string;
    pricingTicker: string;
    isin: string | null;
    wkn: string | null;
    priceFeedStatus: PriceFeedStatus;
    quoteVerifiedAt: string | null;
  },
  mark?: SavedInstrumentMark | null,
): FleetRow[] {
  const verified = Boolean(instrument.quoteVerifiedAt);
  let status = instrument.priceFeedStatus;
  if (verified && (status === "unresolved" || status === "na")) {
    // Quote test passed; mark apply may still be catching up.
    status = "delayed";
  }

  const stampedPrice =
    mark?.lastPrice != null && mark.lastPrice > 0 ? mark.lastPrice : null;
  if (stampedPrice != null && (status === "unresolved" || status === "na")) {
    status = "delayed";
  }

  return rows.map((row) => {
    if (row.symbol !== instrument.symbol) return row;
    const lastPriceNative =
      stampedPrice != null
        ? overlayLastPriceNative({
            stampedPrice,
            markNative: mark?.lastPriceNative,
            markCurrency: mark?.nativeCurrency,
            holdingCurrency: row.currency,
          })
        : row.lastPriceNative;
    return {
      ...row,
      assetClass: instrument.assetClass,
      pricingTicker: instrument.pricingTicker,
      instrumentIsin: instrument.isin,
      instrumentWkn: instrument.wkn,
      priceFeedStatus: status,
      ...(stampedPrice != null
        ? {
            lastPrice: stampedPrice,
            lastPriceNative,
            // lastPrice is portfolio-base EUR — MV follows; P&L waits for apply.
            marketValue: row.quantity * stampedPrice,
            priceUpdatedAt: mark?.priceUpdatedAt ?? row.priceUpdatedAt,
          }
        : {}),
    };
  });
}

/**
 * Merge server fleet rows with optimistic client metadata.
 * Server is authoritative for membership (full sells / closes drop local-only rows).
 * Local wins only when it has a strictly better feed status or newer price mark.
 */
/**
 * Which positions are held, and how many: what a sell, import or delete
 * changes. Prices and feed status stay out (they move all the time).
 */
export function fleetRowsMembershipKey(
  rows: readonly Pick<FleetRow, "id" | "quantity" | "symbol">[],
): string {
  return rows.map((row) => `${row.id}:${row.quantity}:${row.symbol}`).join("|");
}

export function mergeFleetRowsById(
  server: FleetRow[],
  local: FleetRow[],
): FleetRow[] {
  const localById = new Map(local.map((row) => [row.id, row]));
  return server.map((serverRow) => {
    const localRow = localById.get(serverRow.id);
    if (!localRow) return serverRow;
    return shouldPreferLocalFleetRow(localRow, serverRow)
      ? localRow
      : serverRow;
  });
}

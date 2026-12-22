/** Unsettled Wertpapierabrechnung overlay — Logbook vs cash of the same bank login. */

import { settlementAwareBaseTotal } from "@/lib/captain/ledger/avg-cost";
import {
  isLogbookCashSymbol,
  normalizeIsin,
  normalizeWkn,
} from "@/lib/captain/pricing/instrument-identity-shared";
import { logbookRowIsDepotSnapshot } from "@/lib/captain/reports/logbook-row-shared";
import { logbookCashFlowSign } from "@/lib/captain/reports/transaction-amount-shared";

/** Recent trades only — T+1 / T+2 plus a weekend. */
export const PENDING_SETTLEMENT_TRADE_LOOKBACK_DAYS = 5;
/**
 * Giro can book a sale days before Depotumsätze arrive.
 * Keep the double-count note up for two weeks, then drop it.
 */
export const BOOKED_SALE_STILL_HELD_LOOKBACK_DAYS = 14;
/** Giro Abrechnung can book the day before a Valuta-dated logbook row. */
export const PENDING_SETTLEMENT_MATCH_PAD_BEFORE_DAYS = 1;
/** EU T+2 and a Friday → Tuesday hop. */
export const PENDING_SETTLEMENT_MATCH_PAD_AFTER_DAYS = 4;
/** Hide noise (tiny fees) — stock buys are hundreds+. */
export const PENDING_SETTLEMENT_MIN_ABS_EUR = 25;
export const PENDING_SETTLEMENT_ABS_TOLERANCE_EUR = 2;
export const PENDING_SETTLEMENT_REL_TOLERANCE = 0.01;
export const PENDING_SETTLEMENT_MAX_TRADES = 8;
/** Same-day Käufe often settle as one Giro Abrechnung. */
export const PENDING_SETTLEMENT_MAX_BUNDLE = 3;

export type PendingSettlementTradeType = "buy" | "sell";

export type PendingSettlementTrade = {
  id: string;
  accountId: string;
  date: string;
  symbol: string;
  name: string | null;
  transactionType: PendingSettlementTradeType;
  /** Stored magnitude or already-signed — helper uses abs + type sign. */
  amountEur: number;
  quantity: number;
  price?: number | null;
  fee?: number | null;
  feeBase?: number | null;
  notes?: string | null;
  accountType?: string | null;
  /** Normalized institution label. Fallback when a login id is missing. */
  institutionKey?: string | null;
  /** Aggregator login id. Depot and Giro on one bank share it. */
  institutionLoginId?: string | null;
};

export type PendingSettlementActual = {
  id: string;
  accountId: string;
  date: string;
  payee: string;
  bankPayee?: string | null;
  notes?: string | null;
  /** Always a magnitude; direction is `flow`. */
  amount: number;
  flow: "income" | "expense";
  institutionKey?: string | null;
  /** Aggregator login id. Depot and Giro on one bank share it. */
  institutionLoginId?: string | null;
};

export type PendingSettlementUnmatchedTrade = {
  id: string;
  symbol: string;
  date: string;
  transactionType: PendingSettlementTradeType;
  /** Signed cash effect still missing on Giro (buy −, sell +). */
  cashEffect: number;
};

export type PendingSettlementCitation = {
  kind: "logbook";
  id: string;
  label: string;
};

export type PendingSettlementWhisperKind = "buy" | "sell" | "net";

/** Sale cash is already on Giro and the name is still an open holding. */
export type BookedSaleStillHeld = {
  id: string;
  /** Holding ticker, else WKN or ISIN. */
  symbol: string;
  date: string;
  /** Positive cash already booked. */
  amount: number;
};

export type PendingSettlementSnapshot = {
  asOf: string;
  /**
   * Signed cash adjustment for economic wealth vs booked Giro.
   * Negative = cash still includes unsettled buys (AUM overstated).
   */
  unsettledCashDelta: number;
  tradeCount: number;
  trades: PendingSettlementUnmatchedTrade[];
  citations: PendingSettlementCitation[];
  /** Sum of sale cash that is booked while the position is still open. */
  bookedSalesStillHeldAmount: number;
  bookedSalesStillHeld: BookedSaleStillHeld[];
};

export const EMPTY_PENDING_SETTLEMENT_SNAPSHOT: PendingSettlementSnapshot = {
  asOf: "",
  unsettledCashDelta: 0,
  tradeCount: 0,
  trades: [],
  citations: [],
  bookedSalesStillHeldAmount: 0,
  bookedSalesStillHeld: [],
};

export function emptyPendingSettlementSnapshot(
  asOf: string,
): PendingSettlementSnapshot {
  return { ...EMPTY_PENDING_SETTLEMENT_SNAPSHOT, asOf };
}

export function addIsoUtcDays(iso: string, days: number): string {
  const trimmed = iso.trim().slice(0, 10);
  const ms = Date.parse(`${trimmed}T12:00:00.000Z`);
  if (Number.isNaN(ms)) return trimmed;
  return new Date(ms + days * 86_400_000).toISOString().slice(0, 10);
}

export function pendingSettlementTradeSince(asOf: string): string {
  return addIsoUtcDays(asOf, -PENDING_SETTLEMENT_TRADE_LOOKBACK_DAYS);
}

export function pendingSettlementActualSince(asOf: string): string {
  return addIsoUtcDays(
    asOf,
    -(
      PENDING_SETTLEMENT_TRADE_LOOKBACK_DAYS +
      PENDING_SETTLEMENT_MATCH_PAD_BEFORE_DAYS
    ),
  );
}

export function bookedSaleStillHeldSince(asOf: string): string {
  return addIsoUtcDays(asOf, -BOOKED_SALE_STILL_HELD_LOOKBACK_DAYS);
}

/** Logbook sells that could still pair with a Giro sale in the held window. */
export function bookedSaleTradeSince(asOf: string): string {
  return addIsoUtcDays(
    asOf,
    -(
      BOOKED_SALE_STILL_HELD_LOOKBACK_DAYS +
      PENDING_SETTLEMENT_MATCH_PAD_AFTER_DAYS
    ),
  );
}

const SECURITIES_SETTLEMENT_TEXT =
  /wertpapierabrechnung|wertpapier\b|wp[\s.-]?abrechnung|depotabrechnung|effektenabrechnung|securities\s+settlement|stock\s+(?:purchase|sale)|stückzinsen|stueckzinsen/i;

const ISIN_TOKEN = /\b[A-Z]{2}[A-Z0-9]{9}\d\b/i;
const WKN_TOKEN = /\bWKN\s+[A-Z0-9]{6}\b/i;

export function isSecuritiesSettlementText(
  text: string | null | undefined,
): boolean {
  const raw = (text ?? "").trim();
  if (!raw) return false;
  return (
    SECURITIES_SETTLEMENT_TEXT.test(raw) ||
    ISIN_TOKEN.test(raw) ||
    WKN_TOKEN.test(raw)
  );
}

function actualSearchText(row: PendingSettlementActual): string {
  return [row.payee, row.bankPayee, row.notes].filter(Boolean).join(" ");
}

export function actualLooksLikeSecuritiesSettlement(
  row: PendingSettlementActual,
): boolean {
  return isSecuritiesSettlementText(actualSearchText(row));
}

const BOOKED_SALE_VERB = /verkauf|securities\s+sale|stock\s+sale|\bsell\b/i;
const BOOKED_SALE_EXCLUDE =
  /dividende|dividend|ertrag|aussch[uü]ttung|st[uü]ckzins|kupons?|coupon|zinsgutschrift|\binterest\b/i;

/** Income row that is a securities sale, not a dividend or coupon. */
export function actualLooksLikeBookedSale(
  row: PendingSettlementActual,
): boolean {
  if (row.flow !== "income") return false;
  const text = actualSearchText(row);
  if (!text) return false;
  if (BOOKED_SALE_EXCLUDE.test(text)) return false;
  if (!BOOKED_SALE_VERB.test(text)) return false;
  return actualLooksLikeSecuritiesSettlement(row);
}

export function actualMentionsInstrument(
  row: PendingSettlementActual,
  trade: Pick<PendingSettlementTrade, "symbol" | "name">,
): boolean {
  const hay = actualSearchText(row).toUpperCase();
  if (!hay) return false;
  const symbol = trade.symbol.trim().toUpperCase();
  if (symbol.length >= 2 && hay.includes(symbol)) return true;
  const name = trade.name?.trim().toUpperCase() ?? "";
  if (name.length >= 4 && hay.includes(name)) return true;
  return false;
}

export function pendingSettlementAmountsClose(a: number, b: number): boolean {
  const diff = Math.abs(a - b);
  const scale = Math.max(Math.abs(a), Math.abs(b), 1);
  return (
    diff <= PENDING_SETTLEMENT_ABS_TOLERANCE_EUR ||
    diff / scale <= PENDING_SETTLEMENT_REL_TOLERANCE
  );
}

export function tradeCashEffect(trade: PendingSettlementTrade): number {
  const sign = logbookCashFlowSign(trade.transactionType);
  if (sign === 0) return 0;
  const absQty = Math.abs(trade.quantity);
  const amount = Math.abs(trade.amountEur);
  const feeBase = trade.feeBase ?? trade.fee ?? 0;
  const settlement = settlementAwareBaseTotal({
    amount,
    feeBase: Number.isFinite(feeBase) ? feeBase : 0,
    price: trade.price,
    absQty,
  });
  if (!Number.isFinite(settlement)) return sign * amount;
  return sign * Math.abs(settlement);
}

export function actualCashEffect(row: PendingSettlementActual): number {
  const magnitude = Math.abs(row.amount);
  return row.flow === "expense" ? -magnitude : magnitude;
}

function isSettlementTradeShape(trade: PendingSettlementTrade): boolean {
  if (trade.transactionType !== "buy" && trade.transactionType !== "sell") {
    return false;
  }
  if (trade.accountType && trade.accountType !== "bank_portfolio") {
    return false;
  }
  if (isLogbookCashSymbol(trade.symbol)) return false;
  if (logbookRowIsDepotSnapshot(trade.notes)) return false;
  return Math.abs(tradeCashEffect(trade)) >= 0.01;
}

export function isPendingSettlementCandidateTrade(
  trade: PendingSettlementTrade,
  asOf: string,
): boolean {
  if (!isSettlementTradeShape(trade)) return false;
  const date = trade.date.trim().slice(0, 10);
  if (date > asOf) return false;
  if (date < pendingSettlementTradeSince(asOf)) return false;
  return true;
}

/** Prior-month trades whose T+2 window can still book on Giro this month. */
export function crossMonthValutaTradeSince(monthStart: string): string {
  return addIsoUtcDays(monthStart, -PENDING_SETTLEMENT_MATCH_PAD_AFTER_DAYS);
}

export function isCrossMonthValutaCandidateTrade(
  trade: PendingSettlementTrade,
  monthStart: string,
): boolean {
  if (!isSettlementTradeShape(trade)) return false;
  const date = trade.date.trim().slice(0, 10);
  const start = monthStart.trim().slice(0, 10);
  if (date >= start) return false;
  return date >= crossMonthValutaTradeSince(start);
}

function isoInInclusiveRange(
  date: string,
  start: string,
  end: string,
): boolean {
  const day = date.trim().slice(0, 10);
  return day >= start && day <= end;
}

function settlementIdentityPart(value: string | null | undefined): string {
  return value?.trim() ?? "";
}

/**
 * Pair a trade with cash of the same bank login.
 * Login id wins when both sides have one (any institution, two logins stay apart).
 * Otherwise the institution name matches a file-imported depot to that bank's Giro.
 * A known login never absorbs a book that belongs to a different name.
 */
function institutionAllows(
  trade: {
    institutionKey?: string | null;
    institutionLoginId?: string | null;
  },
  actual: {
    institutionKey?: string | null;
    institutionLoginId?: string | null;
  },
): boolean {
  const tradeLogin = settlementIdentityPart(trade.institutionLoginId);
  const actualLogin = settlementIdentityPart(actual.institutionLoginId);
  if (tradeLogin && actualLogin) return tradeLogin === actualLogin;

  const tradeName = settlementIdentityPart(trade.institutionKey);
  const actualName = settlementIdentityPart(actual.institutionKey);
  if (tradeName && actualName) return tradeName === actualName;

  if (tradeLogin || actualLogin) return false;
  return true;
}

export type BrokerCashShellRow = {
  depotAccountId: string;
  shellAccountId: string;
  shellAccountType: string;
};

/**
 * Cash shells settle the parent depot and any child book on that same connection.
 * A child depot row is not itself a cash balance.
 */
export function brokerCashLinksFromShells(
  rows: readonly BrokerCashShellRow[],
): { depotAccountId: string; cashAccountId: string }[] {
  const cashByParent = new Map<string, Set<string>>();
  const childDepotsByParent = new Map<string, Set<string>>();
  for (const row of rows) {
    const parent = row.depotAccountId.trim();
    const shell = row.shellAccountId.trim();
    if (!parent || !shell) continue;
    if (row.shellAccountType === "bank_cash") {
      const cash = cashByParent.get(parent) ?? new Set<string>();
      cash.add(shell);
      cashByParent.set(parent, cash);
      continue;
    }
    if (row.shellAccountType === "bank_portfolio" && shell !== parent) {
      const children = childDepotsByParent.get(parent) ?? new Set<string>();
      children.add(shell);
      childDepotsByParent.set(parent, children);
    }
  }

  const links: { depotAccountId: string; cashAccountId: string }[] = [];
  for (const [parent, cashIds] of cashByParent) {
    const depots = [parent, ...(childDepotsByParent.get(parent) ?? [])];
    for (const depotAccountId of depots) {
      for (const cashAccountId of cashIds) {
        links.push({ depotAccountId, cashAccountId });
      }
    }
  }
  return links;
}

/** Latest cash-shell snapshot date per depot. Empty when that login has no snapshot. */
export function brokerCashSnapshotAsOfByDepot(input: {
  shells: readonly BrokerCashShellRow[];
  snapshotAsOfByCashAccount: ReadonlyMap<string, string>;
}): Map<string, string> {
  const links = brokerCashLinksFromShells(input.shells);
  const out = new Map<string, string>();
  for (const link of links) {
    const asOf =
      input.snapshotAsOfByCashAccount
        .get(link.cashAccountId)
        ?.trim()
        .slice(0, 10) ?? "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf)) continue;
    const prev = out.get(link.depotAccountId) ?? "";
    if (asOf > prev) out.set(link.depotAccountId, asOf);
  }
  return out;
}

/** True when this login's cash balance was snapshotted on or after the trade. */
export function brokerCashSnapshotCoversTrade(
  tradeDate: string,
  snapshotAsOf: string | null | undefined,
): boolean {
  const snap = snapshotAsOf?.trim().slice(0, 10) ?? "";
  const day = tradeDate.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(snap) || !/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    return false;
  }
  return snap >= day;
}

export function omitTradesCoveredByBrokerCash<
  T extends { accountId: string; date: string },
>(trades: readonly T[], snapshotAsOfByDepot: ReadonlyMap<string, string>): T[] {
  return trades.filter(
    (trade) =>
      !brokerCashSnapshotCoversTrade(
        trade.date,
        snapshotAsOfByDepot.get(trade.accountId),
      ),
  );
}

function matchScore(
  trade: PendingSettlementTrade,
  actual: PendingSettlementActual,
  effectDiff: number,
): number {
  const identity = actualLooksLikeSecuritiesSettlement(actual);
  const instrument = actualMentionsInstrument(actual, trade);
  let score = 0;
  if (identity) score += 8;
  if (instrument) score += 4;
  score += Math.max(0, 2 - Math.min(2, effectDiff));
  const tradeDay = trade.date.trim().slice(0, 10);
  const actualDay = actual.date.trim().slice(0, 10);
  const dayGap = Math.abs(
    (Date.parse(`${actualDay}T12:00:00.000Z`) -
      Date.parse(`${tradeDay}T12:00:00.000Z`)) /
      86_400_000,
  );
  if (Number.isFinite(dayGap)) score += Math.max(0, 1.5 - dayGap * 0.25);
  return score;
}

type RankedTrade = {
  trade: PendingSettlementTrade;
  cashEffect: number;
};

function actualWindowForTrade(
  trade: PendingSettlementTrade,
  asOf: string,
): { start: string; end: string } {
  const start = addIsoUtcDays(
    trade.date,
    -PENDING_SETTLEMENT_MATCH_PAD_BEFORE_DAYS,
  );
  const windowEnd = addIsoUtcDays(
    trade.date,
    PENDING_SETTLEMENT_MATCH_PAD_AFTER_DAYS,
  );
  return { start, end: windowEnd < asOf ? windowEnd : asOf };
}

function combinations<T>(items: readonly T[], size: number): T[][] {
  if (size <= 0 || size > items.length) return [];
  if (size === 1) return items.map((item) => [item]);
  const out: T[][] = [];
  for (let i = 0; i <= items.length - size; i += 1) {
    const head = items[i];
    if (head == null) continue;
    for (const rest of combinations(items.slice(i + 1), size - 1)) {
      out.push([head, ...rest]);
    }
  }
  return out;
}

function findBundleForActual(
  actual: PendingSettlementActual,
  leftover: readonly RankedTrade[],
  asOf: string,
): RankedTrade[] | null {
  const actualEffect = actualCashEffect(actual);
  const candidates = leftover.filter((row) => {
    if (!institutionAllows(row.trade, actual)) {
      return false;
    }
    if (
      actualEffect !== 0 &&
      Math.sign(row.cashEffect) !== Math.sign(actualEffect)
    ) {
      return false;
    }
    const { start, end } = actualWindowForTrade(row.trade, asOf);
    return isoInInclusiveRange(actual.date, start, end);
  });
  if (candidates.length < 2) return null;

  let best: { rows: RankedTrade[]; diff: number; size: number } | null = null;
  const capped = candidates.slice(0, 8);
  for (
    let size = 2;
    size <= Math.min(PENDING_SETTLEMENT_MAX_BUNDLE, capped.length);
    size += 1
  ) {
    for (const combo of combinations(capped, size)) {
      const sum = combo.reduce((acc, row) => acc + row.cashEffect, 0);
      if (!pendingSettlementAmountsClose(sum, actualEffect)) continue;
      const diff = Math.abs(sum - actualEffect);
      if (
        !best ||
        diff < best.diff ||
        (diff === best.diff && size < best.size)
      ) {
        best = { rows: combo, diff, size };
      }
    }
  }
  return best?.rows ?? null;
}

export type SettlementPair = {
  trade: PendingSettlementTrade;
  tradeCashEffect: number;
  actual: PendingSettlementActual;
};

function consumeBundledActuals(
  leftover: RankedTrade[],
  actuals: readonly PendingSettlementActual[],
  usedActuals: Set<string>,
  asOf: string,
  matched: SettlementPair[],
): RankedTrade[] {
  const matchedTradeIds = new Set<string>();
  for (const actual of actuals) {
    if (usedActuals.has(actual.id)) continue;
    if (!actualLooksLikeSecuritiesSettlement(actual)) continue;
    const open = leftover.filter((row) => !matchedTradeIds.has(row.trade.id));
    const bundle = findBundleForActual(actual, open, asOf);
    if (!bundle) continue;
    usedActuals.add(actual.id);
    for (const row of bundle) {
      matchedTradeIds.add(row.trade.id);
      matched.push({
        trade: row.trade,
        tradeCashEffect: row.cashEffect,
        actual,
      });
    }
  }
  return leftover.filter((row) => !matchedTradeIds.has(row.trade.id));
}

function matchSettlementPairs(
  asOf: string,
  trades: readonly RankedTrade[],
  actuals: readonly PendingSettlementActual[],
): { matched: SettlementPair[]; unmatched: RankedTrade[] } {
  const usedActuals = new Set<string>();
  const leftover: RankedTrade[] = [];
  const matched: SettlementPair[] = [];

  for (const row of trades) {
    const { start, end } = actualWindowForTrade(row.trade, asOf);

    let best: {
      actual: PendingSettlementActual;
      score: number;
      diff: number;
    } | null = null;

    for (const actual of actuals) {
      if (usedActuals.has(actual.id)) continue;
      if (!isoInInclusiveRange(actual.date, start, end)) {
        continue;
      }
      if (!institutionAllows(row.trade, actual)) {
        continue;
      }
      const identity = actualLooksLikeSecuritiesSettlement(actual);
      const instrument = actualMentionsInstrument(actual, row.trade);
      if (!identity && !instrument) continue;
      const actualEffect = actualCashEffect(actual);
      if (!pendingSettlementAmountsClose(row.cashEffect, actualEffect)) {
        continue;
      }
      const diff = Math.abs(row.cashEffect - actualEffect);
      const score = matchScore(row.trade, actual, diff);
      if (
        !best ||
        score > best.score ||
        (score === best.score && diff < best.diff)
      ) {
        best = { actual, score, diff };
      }
    }

    if (best) {
      usedActuals.add(best.actual.id);
      matched.push({
        trade: row.trade,
        tradeCashEffect: row.cashEffect,
        actual: best.actual,
      });
      continue;
    }
    leftover.push(row);
  }

  const unmatched = consumeBundledActuals(
    leftover,
    actuals,
    usedActuals,
    asOf,
    matched,
  );
  return { matched, unmatched };
}

function rankSettlementTrades(
  trades: readonly PendingSettlementTrade[],
  isCandidate: (trade: PendingSettlementTrade) => boolean,
): RankedTrade[] {
  return trades
    .filter(isCandidate)
    .map((trade) => ({ trade, cashEffect: tradeCashEffect(trade) }))
    .filter((row) => Number.isFinite(row.cashEffect) && row.cashEffect !== 0)
    .sort((a, b) => {
      const dateCmp = b.trade.date.localeCompare(a.trade.date);
      if (dateCmp !== 0) return dateCmp;
      return Math.abs(b.cashEffect) - Math.abs(a.cashEffect);
    });
}

export function detectPendingSettlement(input: {
  asOf: string;
  trades: readonly PendingSettlementTrade[];
  actuals: readonly PendingSettlementActual[];
}): PendingSettlementSnapshot {
  const asOf = input.asOf.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf)) {
    return emptyPendingSettlementSnapshot(asOf);
  }

  const { unmatched: stillOpen } = matchSettlementPairs(
    asOf,
    rankSettlementTrades(input.trades, (trade) =>
      isPendingSettlementCandidateTrade(trade, asOf),
    ),
    input.actuals,
  );
  const unmatched: PendingSettlementUnmatchedTrade[] = stillOpen.map(
    ({ trade, cashEffect }) => ({
      id: trade.id,
      symbol: trade.symbol.trim().toUpperCase() || trade.symbol,
      date: trade.date.trim().slice(0, 10),
      transactionType: trade.transactionType,
      cashEffect,
    }),
  );

  const unsettledCashDelta = roundCents(
    unmatched.reduce((sum, row) => sum + row.cashEffect, 0),
  );
  if (
    unmatched.length === 0 ||
    Math.abs(unsettledCashDelta) < PENDING_SETTLEMENT_MIN_ABS_EUR
  ) {
    return emptyPendingSettlementSnapshot(asOf);
  }

  const shown = unmatched.slice(0, PENDING_SETTLEMENT_MAX_TRADES);
  return {
    asOf,
    unsettledCashDelta,
    tradeCount: unmatched.length,
    trades: shown,
    citations: shown.map((row) => ({
      kind: "logbook" as const,
      id: row.id,
      label: `${row.symbol} · ${row.date}`,
    })),
    bookedSalesStillHeldAmount: 0,
    bookedSalesStillHeld: [],
  };
}

export type OpenHoldingForSettlement = {
  accountId: string;
  symbol: string;
  name: string | null;
  isin: string | null;
  wkn: string | null;
  quantity: number;
  institutionKey?: string | null;
  institutionLoginId?: string | null;
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function holdingDisplaySymbol(holding: OpenHoldingForSettlement): string {
  const symbol = holding.symbol.trim().toUpperCase();
  if (symbol && !isLogbookCashSymbol(symbol)) return symbol;
  return normalizeWkn(holding.wkn) ?? normalizeIsin(holding.isin) ?? "";
}

function holdingMatchesSaleText(
  holding: OpenHoldingForSettlement,
  text: string,
): boolean {
  const hay = text.toUpperCase();
  if (!hay) return false;
  const isin = normalizeIsin(holding.isin);
  const wkn = normalizeWkn(holding.wkn);
  if (isin && hay.includes(isin)) return true;
  if (wkn && new RegExp(`\\b${wkn}\\b`).test(hay)) return true;
  const symbol = holding.symbol.trim().toUpperCase();
  if (normalizeIsin(symbol) && hay.includes(symbol)) return true;
  if (normalizeWkn(symbol) && new RegExp(`\\b${symbol}\\b`).test(hay)) {
    return true;
  }
  if (
    symbol.length >= 3 &&
    !isLogbookCashSymbol(symbol) &&
    new RegExp(`\\b${escapeRegExp(symbol)}\\b`).test(hay)
  ) {
    return true;
  }
  const name = holding.name?.trim().toUpperCase() ?? "";
  if (name.length >= 5 && new RegExp(`\\b${escapeRegExp(name)}\\b`).test(hay)) {
    return true;
  }
  return false;
}

function holdingStillOpenForSale(
  actual: PendingSettlementActual,
  holdings: readonly OpenHoldingForSettlement[],
): OpenHoldingForSettlement | null {
  const text = actualSearchText(actual);
  for (const holding of holdings) {
    if (!(holding.quantity > 0.0000001)) continue;
    if (isLogbookCashSymbol(holding.symbol)) continue;
    if (!institutionAllows(holding, actual)) continue;
    if (holdingMatchesSaleText(holding, text)) return holding;
  }
  return null;
}

function isBookedSaleInWindow(
  actual: PendingSettlementActual,
  asOf: string,
): boolean {
  const date = actual.date.trim().slice(0, 10);
  if (!isIsoDay(date) || date > asOf || date < bookedSaleStillHeldSince(asOf)) {
    return false;
  }
  if (Math.abs(actual.amount) < PENDING_SETTLEMENT_MIN_ABS_EUR) return false;
  return actualLooksLikeBookedSale(actual);
}

export function emptyBookedSalesStillHeld(): {
  amount: number;
  sales: BookedSaleStillHeld[];
} {
  return { amount: 0, sales: [] };
}

/**
 * Giro sale whose matching depot sell is missing, while the name is still open.
 * Wealth then counts the cash and the shares. Does not rewrite AUM.
 */
export function detectBookedSalesStillHeld(input: {
  asOf: string;
  trades: readonly PendingSettlementTrade[];
  actuals: readonly PendingSettlementActual[];
  holdings: readonly OpenHoldingForSettlement[];
}): { amount: number; sales: BookedSaleStillHeld[] } {
  const asOf = input.asOf.trim().slice(0, 10);
  if (!isIsoDay(asOf)) return emptyBookedSalesStillHeld();

  const saleActuals = input.actuals.filter((row) =>
    isBookedSaleInWindow(row, asOf),
  );
  if (saleActuals.length === 0) return emptyBookedSalesStillHeld();

  const { matched } = matchSettlementPairs(
    asOf,
    rankSettlementTrades(input.trades, isSettlementTradeShape),
    input.actuals,
  );
  const matchedActualIds = new Set(matched.map((pair) => pair.actual.id));

  const sales: BookedSaleStillHeld[] = [];
  for (const actual of saleActuals) {
    if (matchedActualIds.has(actual.id)) continue;
    const holding = holdingStillOpenForSale(actual, input.holdings);
    if (!holding) continue;
    sales.push({
      id: actual.id,
      symbol: holdingDisplaySymbol(holding),
      date: actual.date.trim().slice(0, 10),
      amount: roundCents(Math.abs(actual.amount)),
    });
  }

  sales.sort((a, b) => b.amount - a.amount);
  const amount = roundCents(sales.reduce((sum, row) => sum + row.amount, 0));
  if (sales.length === 0 || amount < PENDING_SETTLEMENT_MIN_ABS_EUR) {
    return emptyBookedSalesStillHeld();
  }
  return {
    amount,
    sales: sales.slice(0, PENDING_SETTLEMENT_MAX_TRADES),
  };
}

export type CrossMonthValutaTrade = {
  symbol: string;
  date: string;
  cashEffect: number;
};

export type CrossMonthValuta = {
  amount: number;
  trades: CrossMonthValutaTrade[];
};

export const EMPTY_CROSS_MONTH_VALUTA: CrossMonthValuta = {
  amount: 0,
  trades: [],
};

export function emptyCrossMonthValuta(): CrossMonthValuta {
  return { amount: 0, trades: [] };
}

function isIsoDay(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

/**
 * Giro Wertpapierabrechnung this month for logbook trades dated last month.
 * In-month buys/sells stay out — they are cash↔lots, not this sleeve.
 */
export function detectCrossMonthValuta(input: {
  monthStart: string;
  nextMonthStart: string;
  asOf: string;
  trades: readonly PendingSettlementTrade[];
  actuals: readonly PendingSettlementActual[];
}): CrossMonthValuta {
  const monthStart = input.monthStart.trim().slice(0, 10);
  const nextMonthStart = input.nextMonthStart.trim().slice(0, 10);
  const asOf = input.asOf.trim().slice(0, 10);
  if (
    !isIsoDay(monthStart) ||
    !isIsoDay(nextMonthStart) ||
    !isIsoDay(asOf) ||
    monthStart >= nextMonthStart
  ) {
    return emptyCrossMonthValuta();
  }

  const { matched } = matchSettlementPairs(
    asOf,
    rankSettlementTrades(input.trades, (trade) =>
      isCrossMonthValutaCandidateTrade(trade, monthStart),
    ),
    input.actuals,
  );

  const trades: CrossMonthValutaTrade[] = [];
  const seen = new Set<string>();
  for (const pair of matched) {
    const actualDay = pair.actual.date.trim().slice(0, 10);
    if (actualDay < monthStart || actualDay >= nextMonthStart) continue;
    if (seen.has(pair.trade.id)) continue;
    seen.add(pair.trade.id);
    trades.push({
      symbol: pair.trade.symbol.trim().toUpperCase() || pair.trade.symbol,
      date: pair.trade.date.trim().slice(0, 10),
      cashEffect: roundCents(pair.tradeCashEffect),
    });
  }

  trades.sort((a, b) => Math.abs(b.cashEffect) - Math.abs(a.cashEffect));
  const amount = roundCents(
    trades.reduce((sum, row) => sum + row.cashEffect, 0),
  );
  if (
    trades.length === 0 ||
    Math.abs(amount) < PENDING_SETTLEMENT_MIN_ABS_EUR
  ) {
    return emptyCrossMonthValuta();
  }
  return {
    amount,
    trades: trades.slice(0, PENDING_SETTLEMENT_MAX_TRADES),
  };
}

export function shouldShowPendingSettlementWhisper(
  snapshot: PendingSettlementSnapshot | null | undefined,
): boolean {
  if (!snapshot) return false;
  if (snapshot.tradeCount <= 0) return false;
  return (
    Math.abs(snapshot.unsettledCashDelta) >= PENDING_SETTLEMENT_MIN_ABS_EUR
  );
}

export function pendingSettlementWhisperKind(
  snapshot: PendingSettlementSnapshot,
): PendingSettlementWhisperKind | null {
  if (!shouldShowPendingSettlementWhisper(snapshot)) return null;
  const types = new Set(snapshot.trades.map((row) => row.transactionType));
  if (types.size === 1 && types.has("buy")) return "buy";
  if (types.size === 1 && types.has("sell")) return "sell";
  return "net";
}

export function shouldShowBookedSalesStillHeld(
  snapshot: PendingSettlementSnapshot | null | undefined,
): boolean {
  if (!snapshot) return false;
  if (snapshot.bookedSalesStillHeld.length === 0) return false;
  return snapshot.bookedSalesStillHeldAmount >= PENDING_SETTLEMENT_MIN_ABS_EUR;
}

function roundCents(value: number): number {
  return Math.round(value * 100) / 100;
}

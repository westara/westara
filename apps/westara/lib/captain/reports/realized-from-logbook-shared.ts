import { isBtcWatchNonRealizingExit } from "@/lib/captain/btc-watch/btc-watch-map-txs-shared";
import type { LogbookPositionEvent } from "@/lib/captain/fleet/holdings-from-logbook-shared";
import {
  applyFifoDecreaseWithBasis,
  applyFifoIncrease,
  applyFifoStockSplit,
  type CostBasisMethod,
  type FifoPosition,
  normalizeCostBasisMethod,
  POSITION_QTY_EPSILON,
  unitCostBaseForIncrease,
} from "@/lib/captain/ledger";
import {
  applyStockSplitToPosition,
  ledgerEventSortKey,
  normalizeLedgerEventsForReplay,
  parseStockSplitNotes,
} from "@/lib/captain/ledger/stock-split-shared";
import { transactionQuantityDelta } from "@/lib/captain/reports/logbook-shared";

export type RealizedSellEvent = LogbookPositionEvent & {
  tax?: number;
  taxBase?: number | null;
  feeBase?: number | null;
};

export type RealizedSellSlice = {
  /** Source sell/transfer_out event id when provided on the event. */
  eventId: string | null;
  sellDate: string;
  openDate: string;
  /** Quantity used for this slice (may be less than requested when clipped). */
  quantity: number;
  /** Requested exit quantity before lot availability clip. */
  requestedQuantity: number;
  /** True when exit qty exceeded open lots (slice is for available qty only). */
  clipped: boolean;
  costBasisSold: number;
  grossRealizedPnl: number;
  netRealizedPnl: number;
  grossRealizedPct: number | null;
  netRealizedPct: number | null;
  holdingDays: number | null;
  roundIndex: number;
};

/** Exit types that realize cost-basis P&L against prior increases. */
export function isRealizedExitTransactionType(
  transactionType: string,
): boolean {
  return transactionType === "sell" || transactionType === "transfer_out";
}

type AverageRoundState = {
  active: boolean;
  openDate: string | null;
  qty: number;
  /** Average cost per share in portfolio base (EUR). */
  avgCost: number | null;
  roundIndex: number;
};

function emptyAverageRound(roundIndex: number): AverageRoundState {
  return {
    active: false,
    openDate: null,
    qty: 0,
    avgCost: null,
    roundIndex,
  };
}

function emptyFifoPosition(): FifoPosition {
  return { quantity: 0, avgCost: null, avgCostBase: null, lots: [] };
}

function holdingDaysBetween(openDate: string, sellDate: string): number | null {
  const open = Date.parse(openDate);
  const close = Date.parse(sellDate);
  if (!Number.isFinite(open) || !Number.isFinite(close)) return null;
  const days = Math.round((close - open) / 86_400_000);
  return days >= 0 ? days : null;
}

function startAverageRound(
  state: AverageRoundState,
  openDate: string,
): AverageRoundState {
  return {
    ...emptyAverageRound(state.roundIndex),
    active: true,
    openDate,
    roundIndex: state.roundIndex,
  };
}

/**
 * Base-currency unit cost for realized P&L. Prefer amountEur (+ fee) — never
 * native trade `price`, which would mix USD (etc.) into EUR proceeds.
 */
function unitCostBaseEur(
  event: RealizedSellEvent,
  absQty: number,
): number | null {
  const unitBase = unitCostBaseForIncrease(event, absQty);
  if (unitBase != null && Number.isFinite(unitBase)) return unitBase;
  if (absQty > 0 && Number.isFinite(event.amountEur)) {
    const fee = event.feeBase ?? event.fee ?? 0;
    return (Math.abs(event.amountEur) + fee) / absQty;
  }
  return null;
}

function buildSlice(input: {
  event: RealizedSellEvent;
  sellQty: number;
  absQty: number;
  clipped: boolean;
  openDate: string;
  costBasisSold: number;
  roundIndex: number;
}): RealizedSellSlice {
  const {
    event,
    sellQty,
    absQty,
    clipped,
    openDate,
    costBasisSold,
    roundIndex,
  } = input;
  const eventId =
    typeof event.id === "string" && event.id.trim().length > 0
      ? event.id
      : null;
  const proceeds =
    Math.abs(event.amountEur) * (absQty > 0 ? sellQty / absQty : 0);
  const grossRealized = proceeds - costBasisSold;
  // Portfolio-base P&L: only feeBase/taxBase (never native fee/tax as EUR).
  // Null base columns → treat as 0 rather than inventing FX from native units.
  const fee =
    absQty > 0 && event.feeBase != null && Number.isFinite(event.feeBase)
      ? event.feeBase * (sellQty / absQty)
      : 0;
  const tax =
    absQty > 0 && event.taxBase != null && Number.isFinite(event.taxBase)
      ? event.taxBase * (sellQty / absQty)
      : 0;
  const netRealized = grossRealized - fee - tax;

  return {
    eventId,
    sellDate: event.transactionDate,
    openDate,
    quantity: sellQty,
    requestedQuantity: absQty,
    clipped,
    costBasisSold,
    grossRealizedPnl: grossRealized,
    netRealizedPnl: netRealized,
    grossRealizedPct:
      costBasisSold > 0 ? (grossRealized / costBasisSold) * 100 : null,
    netRealizedPct:
      costBasisSold > 0 ? (netRealized / costBasisSold) * 100 : null,
    holdingDays: holdingDaysBetween(openDate, event.transactionDate),
    roundIndex,
  };
}

function applyAverageBuy(
  state: AverageRoundState,
  event: RealizedSellEvent,
  absQty: number,
) {
  let next = state;
  if (!state.active || state.qty <= POSITION_QTY_EPSILON) {
    next = startAverageRound(state, event.transactionDate);
  }

  const unitCost = unitCostBaseEur(event, absQty);

  let qty = next.qty;
  let avgCost = next.avgCost;
  if (unitCost != null) {
    const priorCost = qty * (avgCost ?? 0);
    qty += absQty;
    avgCost = qty > 0 ? (priorCost + absQty * unitCost) / qty : null;
  } else {
    qty += absQty;
  }

  return { ...next, qty, avgCost };
}

function applyAverageSell(
  state: AverageRoundState,
  event: RealizedSellEvent,
  absQty: number,
): { state: AverageRoundState; slice: RealizedSellSlice | null } {
  if (!state.active || state.qty <= POSITION_QTY_EPSILON) {
    return { state, slice: null };
  }

  const available = state.qty;
  const sellQty = Math.min(absQty, available);
  if (sellQty <= POSITION_QTY_EPSILON) {
    return { state, slice: null };
  }

  const clipped = absQty > available + POSITION_QTY_EPSILON;
  const openDate = state.openDate ?? event.transactionDate;

  const qty = available - sellQty;
  let next: AverageRoundState = { ...state, qty };
  if (qty <= POSITION_QTY_EPSILON) {
    next = emptyAverageRound(state.roundIndex + 1);
  }

  if (state.avgCost == null) {
    return { state: next, slice: null };
  }

  return {
    state: next,
    slice: buildSlice({
      event,
      sellQty,
      absQty,
      clipped,
      openDate,
      costBasisSold: state.avgCost * sellQty,
      roundIndex: state.roundIndex,
    }),
  };
}

function applyAverageOpeningBalance(
  event: RealizedSellEvent,
  absQty: number,
  roundIndex: number,
): AverageRoundState {
  if (absQty <= POSITION_QTY_EPSILON) {
    return emptyAverageRound(roundIndex);
  }
  return {
    active: true,
    openDate: event.transactionDate,
    qty: absQty,
    avgCost: unitCostBaseEur(event, absQty),
    roundIndex,
  };
}

function computeRealizedSlicesAverage(
  events: RealizedSellEvent[],
): RealizedSellSlice[] {
  const sorted = normalizeLedgerEventsForReplay(events);
  const slices: RealizedSellSlice[] = [];
  let state = emptyAverageRound(0);

  for (const event of sorted) {
    if (event.transactionType === "stock_split") {
      const ratio = parseStockSplitNotes(event.notes);
      if (ratio && state.qty > POSITION_QTY_EPSILON) {
        const scaled = applyStockSplitToPosition(
          {
            quantity: state.qty,
            avgCost: state.avgCost,
            avgCostBase: null,
          },
          ratio,
        );
        state = {
          ...state,
          qty: scaled.quantity,
          avgCost: scaled.avgCost,
        };
      }
      continue;
    }

    // Match Fleet open projection: opening_balance replaces lots (does not add).
    if (event.transactionType === "opening_balance") {
      const absQty = event.quantity < 0 ? 0 : Math.abs(event.quantity);
      if (!Number.isFinite(absQty)) continue;
      const nextRound =
        state.qty > POSITION_QTY_EPSILON
          ? state.roundIndex + 1
          : state.roundIndex;
      state = applyAverageOpeningBalance(event, absQty, nextRound);
      continue;
    }

    const delta = transactionQuantityDelta(
      event.transactionType,
      event.quantity,
    );
    if (delta === 0) continue;

    const absQty = Math.abs(delta);

    if (delta > 0) {
      state = applyAverageBuy(state, event, absQty);
      continue;
    }

    const result = applyAverageSell(state, event, absQty);
    state = result.state;
    if (
      result.slice &&
      !isBtcWatchNonRealizingExit(event.transactionType, event.externalRef)
    ) {
      slices.push(result.slice);
    }
  }

  return slices;
}

function computeRealizedSlicesFifo(
  events: RealizedSellEvent[],
): RealizedSellSlice[] {
  const sorted = normalizeLedgerEventsForReplay(events);
  const slices: RealizedSellSlice[] = [];
  let position = emptyFifoPosition();
  let roundIndex = 0;

  for (const event of sorted) {
    if (event.transactionType === "stock_split") {
      const ratio = parseStockSplitNotes(event.notes);
      if (ratio && position.quantity > POSITION_QTY_EPSILON) {
        position = applyFifoStockSplit(position, ratio);
      }
      continue;
    }

    // Match Fleet open projection: opening_balance replaces lots (does not add).
    if (event.transactionType === "opening_balance") {
      const absQty = event.quantity < 0 ? 0 : Math.abs(event.quantity);
      if (!Number.isFinite(absQty)) continue;
      if (position.quantity > POSITION_QTY_EPSILON) {
        roundIndex += 1;
      }
      position =
        absQty <= POSITION_QTY_EPSILON
          ? emptyFifoPosition()
          : applyFifoIncrease(emptyFifoPosition(), event, absQty);
      continue;
    }

    const delta = transactionQuantityDelta(
      event.transactionType,
      event.quantity,
    );
    if (delta === 0) continue;

    const absQty = Math.abs(delta);

    if (delta > 0) {
      position = applyFifoIncrease(position, event, absQty);
      continue;
    }

    if (position.quantity <= POSITION_QTY_EPSILON) continue;

    const decrease = applyFifoDecreaseWithBasis(position, absQty);
    position = decrease.position;

    if (
      decrease.quantitySold <= POSITION_QTY_EPSILON ||
      decrease.costBasisSoldBase == null
    ) {
      if (position.quantity <= POSITION_QTY_EPSILON) {
        roundIndex += 1;
      }
      continue;
    }

    if (isBtcWatchNonRealizingExit(event.transactionType, event.externalRef)) {
      if (position.quantity <= POSITION_QTY_EPSILON) {
        roundIndex += 1;
      }
      continue;
    }

    const openDate = decrease.openDate ?? event.transactionDate;
    slices.push(
      buildSlice({
        event,
        sellQty: decrease.quantitySold,
        absQty,
        clipped: decrease.clipped,
        openDate,
        costBasisSold: decrease.costBasisSoldBase,
        roundIndex,
      }),
    );

    if (position.quantity <= POSITION_QTY_EPSILON) {
      roundIndex += 1;
    }
  }

  return slices;
}

/**
 * Realized P&L for every sell/transfer_out — including partial exits
 * while a position remains open.
 * Default **FIFO** (matches Fleet open cost / bank Einstand); pass `average`
 * for classic running-average cost.
 */
export function computeRealizedSlicesFromEvents(
  events: RealizedSellEvent[],
  method: CostBasisMethod | string | null | undefined = "fifo",
): RealizedSellSlice[] {
  const normalized = normalizeCostBasisMethod(method);
  if (normalized === "average") {
    return computeRealizedSlicesAverage(events);
  }
  return computeRealizedSlicesFifo(events);
}

/** Map of sell/transfer_out event id → realized slice. */
export function computeRealizedPnlByEventId(
  events: RealizedSellEvent[],
  method: CostBasisMethod | string | null | undefined = "fifo",
): Map<string, RealizedSellSlice> {
  const map = new Map<string, RealizedSellSlice>();
  for (const slice of computeRealizedSlicesFromEvents(events, method)) {
    if (slice.eventId) map.set(slice.eventId, slice);
  }
  return map;
}

const DRAFT_SELL_EVENT_ID = "__draft_sell__";

export type RealizedSellDraft = {
  /** When editing, exclude this id from history before applying the draft. */
  excludeEventId?: string | null;
  quantity: number;
  /** Proceeds magnitude (or signed); abs used for cost match. */
  amountEur: number;
  fee?: number;
  tax?: number;
  transactionDate: string;
  createdAt?: string | Date | null;
};

export type RealizedSellPreviewResult = {
  slice: RealizedSellSlice | null;
  /** Open quantity **as of the draft exit date** (before applying draft). */
  openQty: number;
  clipped: boolean;
  /** True when lots exist as-of draft date but cost basis could not be established. */
  basisUnknown: boolean;
  /** True when there are no lots as of the draft date (buys may exist later). */
  noLotsAsOfDate: boolean;
};

function replayOpenState(
  events: RealizedSellEvent[],
  method: CostBasisMethod,
): { openQty: number; avgCost: number | null; hasBasis: boolean } {
  const sorted = normalizeLedgerEventsForReplay(events);

  if (method === "average") {
    let state = emptyAverageRound(0);
    for (const event of sorted) {
      if (event.transactionType === "stock_split") {
        const ratio = parseStockSplitNotes(event.notes);
        if (ratio && state.qty > POSITION_QTY_EPSILON) {
          const scaled = applyStockSplitToPosition(
            {
              quantity: state.qty,
              avgCost: state.avgCost,
              avgCostBase: null,
            },
            ratio,
          );
          state = {
            ...state,
            qty: scaled.quantity,
            avgCost: scaled.avgCost,
          };
        }
        continue;
      }
      if (event.transactionType === "opening_balance") {
        const absQty = event.quantity < 0 ? 0 : Math.abs(event.quantity);
        if (!Number.isFinite(absQty)) continue;
        const nextRound =
          state.qty > POSITION_QTY_EPSILON
            ? state.roundIndex + 1
            : state.roundIndex;
        state = applyAverageOpeningBalance(event, absQty, nextRound);
        continue;
      }
      const delta = transactionQuantityDelta(
        event.transactionType,
        event.quantity,
      );
      if (delta === 0) continue;
      const absQty = Math.abs(delta);
      if (delta > 0) {
        state = applyAverageBuy(state, event, absQty);
        continue;
      }
      state = applyAverageSell(state, event, absQty).state;
    }
    return {
      openQty: state.qty > POSITION_QTY_EPSILON ? state.qty : 0,
      avgCost: state.avgCost,
      hasBasis: state.avgCost != null,
    };
  }

  let position = emptyFifoPosition();
  for (const event of sorted) {
    if (event.transactionType === "stock_split") {
      const ratio = parseStockSplitNotes(event.notes);
      if (ratio && position.quantity > POSITION_QTY_EPSILON) {
        position = applyFifoStockSplit(position, ratio);
      }
      continue;
    }
    if (event.transactionType === "opening_balance") {
      const absQty = event.quantity < 0 ? 0 : Math.abs(event.quantity);
      if (!Number.isFinite(absQty)) continue;
      position =
        absQty <= POSITION_QTY_EPSILON
          ? emptyFifoPosition()
          : applyFifoIncrease(emptyFifoPosition(), event, absQty);
      continue;
    }
    const delta = transactionQuantityDelta(
      event.transactionType,
      event.quantity,
    );
    if (delta === 0) continue;
    const absQty = Math.abs(delta);
    if (delta > 0) {
      position = applyFifoIncrease(position, event, absQty);
      continue;
    }
    position = applyFifoDecreaseWithBasis(position, absQty).position;
  }

  const hasBasis =
    position.quantity > POSITION_QTY_EPSILON &&
    position.lots.some(
      (lot) => lot.unitCostBase != null && Number.isFinite(lot.unitCostBase),
    );

  return {
    openQty: position.quantity > POSITION_QTY_EPSILON ? position.quantity : 0,
    avgCost: position.avgCostBase,
    hasBasis,
  };
}

/**
 * Open quantity for a position after replaying full history (no exit applied).
 */
export function computeOpenQuantityFromEvents(
  events: RealizedSellEvent[],
  method: CostBasisMethod | string | null | undefined = "fifo",
): number {
  return replayOpenState(events, normalizeCostBasisMethod(method)).openQty;
}

/**
 * Position open state using only events that sort **before** the draft boundary.
 * Prevents “future buys” from inflating openQty for an earlier sell draft.
 */
export function computeOpenStateAsOf(
  events: RealizedSellEvent[],
  asOf: {
    transactionDate: string;
    createdAt?: string | Date | null;
  },
  method: CostBasisMethod | string | null | undefined = "fifo",
): { openQty: number; avgCost: number | null; hasBasis: boolean } {
  const boundary: RealizedSellEvent = {
    transactionType: "sell",
    quantity: 0,
    price: null,
    amountEur: 0,
    transactionDate: asOf.transactionDate,
    createdAt: asOf.createdAt ?? `${asOf.transactionDate}T00:00:00.000Z`,
  };
  const boundaryKey = ledgerEventSortKey(boundary);
  const prior = events.filter(
    (event) => ledgerEventSortKey(event) < boundaryKey,
  );
  return replayOpenState(prior, normalizeCostBasisMethod(method));
}

/**
 * Live realized P&L for a draft sell/transfer_out against prior position history.
 * Excludes `excludeEventId` so edits recompute against remaining lots.
 */
export function previewRealizedSellFromHistory(
  history: RealizedSellEvent[],
  draft: RealizedSellDraft,
  transactionType: "sell" | "transfer_out" = "sell",
  method: CostBasisMethod | string | null | undefined = "fifo",
): RealizedSellPreviewResult {
  const normalized = normalizeCostBasisMethod(method);
  const qty = Math.abs(draft.quantity);
  const empty: RealizedSellPreviewResult = {
    slice: null,
    openQty: 0,
    clipped: false,
    basisUnknown: false,
    noLotsAsOfDate: false,
  };
  if (!Number.isFinite(qty) || qty <= POSITION_QTY_EPSILON) return empty;

  const amount = Math.abs(draft.amountEur);
  if (!Number.isFinite(amount)) return empty;

  const excludeId = draft.excludeEventId?.trim() || null;
  const filtered =
    excludeId != null
      ? history.filter((event) => event.id !== excludeId)
      : history;

  const draftCreatedAt =
    draft.createdAt ?? `${draft.transactionDate}T23:59:59.999Z`;
  const asOf = computeOpenStateAsOf(
    filtered,
    {
      transactionDate: draft.transactionDate,
      createdAt: draftCreatedAt,
    },
    normalized,
  );
  const openQty = asOf.openQty;
  const clipped = openQty > 0 && qty > openQty + POSITION_QTY_EPSILON;

  const draftId = excludeId ?? DRAFT_SELL_EVENT_ID;
  const draftEvent: RealizedSellEvent = {
    id: draftId,
    transactionType,
    quantity: -qty,
    price: null,
    amountEur: -amount,
    fee: draft.fee ?? 0,
    tax: draft.tax ?? 0,
    transactionDate: draft.transactionDate,
    createdAt: draftCreatedAt,
  };

  const slice =
    computeRealizedPnlByEventId([...filtered, draftEvent], normalized).get(
      draftId,
    ) ?? null;

  if (slice) {
    return {
      slice,
      openQty,
      clipped: slice.clipped || clipped,
      basisUnknown: false,
      noLotsAsOfDate: false,
    };
  }

  if (openQty <= POSITION_QTY_EPSILON) {
    return {
      slice: null,
      openQty: 0,
      clipped: false,
      basisUnknown: false,
      noLotsAsOfDate: true,
    };
  }

  // Lots as-of date exist but no slice → missing unit cost.
  return {
    slice: null,
    openQty,
    clipped,
    basisUnknown: !asOf.hasBasis,
    noLotsAsOfDate: false,
  };
}

export type RealizedSliceTotals = {
  count: number;
  totalGrossPnl: number;
  totalNetPnl: number;
  totalCostBasisSold: number;
  grossPct: number | null;
  netPct: number | null;
  winners: number;
  losers: number;
  avgHoldingDays: number | null;
};

export function summarizeRealizedSlices(
  slices: RealizedSellSlice[],
): RealizedSliceTotals {
  let totalGrossPnl = 0;
  let totalNetPnl = 0;
  let totalCostBasisSold = 0;
  let winners = 0;
  let losers = 0;
  let holdingSum = 0;
  let holdingCount = 0;

  for (const slice of slices) {
    totalGrossPnl += slice.grossRealizedPnl;
    totalNetPnl += slice.netRealizedPnl;
    totalCostBasisSold += slice.costBasisSold;
    if (slice.grossRealizedPnl > 0) winners += 1;
    else if (slice.grossRealizedPnl < 0) losers += 1;
    if (slice.holdingDays != null) {
      holdingSum += slice.holdingDays;
      holdingCount += 1;
    }
  }

  return {
    count: slices.length,
    totalGrossPnl,
    totalNetPnl,
    totalCostBasisSold,
    grossPct:
      totalCostBasisSold > 0
        ? (totalGrossPnl / totalCostBasisSold) * 100
        : null,
    netPct:
      totalCostBasisSold > 0 ? (totalNetPnl / totalCostBasisSold) * 100 : null,
    winners,
    losers,
    avgHoldingDays:
      holdingCount > 0 ? Math.round(holdingSum / holdingCount) : null,
  };
}

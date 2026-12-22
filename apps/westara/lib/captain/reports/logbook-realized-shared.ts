/**
 * Client-safe helpers for logbook realized P&L display + form preview keys.
 * Values come from cost-basis replay (FIFO default; see realized-from-logbook-shared).
 */

import { isBtcWatchNonRealizingExit } from "@/lib/captain/btc-watch/btc-watch-map-txs-shared";
import type { CostBasisMethod } from "@/lib/captain/ledger/cost-basis-method-shared";
import type {
  LogbookRealizedPnl,
  LogbookRow,
} from "@/lib/captain/reports/logbook-shared";
import {
  isRealizedExitTransactionType,
  previewRealizedSellFromHistory,
  type RealizedSellEvent,
  type RealizedSellSlice,
} from "@/lib/captain/reports/realized-from-logbook-shared";

export type { LogbookRealizedPnl };

export type LogbookRealizedPreviewStatus =
  | "ok"
  | "unavailable"
  | "clipped"
  | "basis_unknown"
  | "no_lots_as_of_date"
  | "currency_deferred";

export type LogbookRealizedPreview = {
  realized: LogbookRealizedPnl | null;
  status: LogbookRealizedPreviewStatus;
  /** Open qty as of the draft exit date (before applying draft). */
  openQty: number;
  clipped: boolean;
};

export function logbookRealizedFromSlice(
  slice: RealizedSellSlice,
): LogbookRealizedPnl {
  return {
    netEur: slice.netRealizedPnl,
    grossEur: slice.grossRealizedPnl,
    netPct: slice.netRealizedPct,
    grossPct: slice.grossRealizedPct,
    costBasisEur: slice.costBasisSold,
    holdingDays: slice.holdingDays,
  };
}

export function logbookRowShowsRealizedPnl(
  transactionType: string,
  externalRef?: string | null,
): boolean {
  if (isBtcWatchNonRealizingExit(transactionType, externalRef)) return false;
  return isRealizedExitTransactionType(transactionType);
}

/** Prefer net (after fee/tax on the exit); fall back to gross for display. */
export function logbookRealizedPrimaryEur(
  realized: LogbookRealizedPnl | null | undefined,
): number | null {
  if (realized == null) return null;
  if (Number.isFinite(realized.netEur)) return realized.netEur;
  if (Number.isFinite(realized.grossEur)) return realized.grossEur;
  return null;
}

export function logbookRealizedPrimaryPct(
  realized: LogbookRealizedPnl | null | undefined,
): number | null {
  if (realized == null) return null;
  if (realized.netPct != null && Number.isFinite(realized.netPct)) {
    return realized.netPct;
  }
  if (realized.grossPct != null && Number.isFinite(realized.grossPct)) {
    return realized.grossPct;
  }
  return null;
}

export function logbookRowRealizedPrimaryEur(
  row: Pick<LogbookRow, "realizedPnl">,
): number | null {
  return logbookRealizedPrimaryEur(row.realizedPnl);
}

/** Cache / fetch key for account+symbol position history (form preview). */
export function buildLogbookPositionEventsQueryKey(input: {
  enabled: boolean;
  accountId: string | null | undefined;
  symbol: string | null | undefined;
}): string | null {
  if (!input.enabled) return null;
  const accountId = input.accountId?.trim();
  const symbol = input.symbol?.trim().toUpperCase();
  if (!accountId || !symbol) return null;
  return `${accountId}:${symbol}`;
}

export function parseLogbookPositionEventsQueryKey(
  key: string,
): { accountId: string; symbol: string } | null {
  const sep = key.indexOf(":");
  if (sep <= 0 || sep >= key.length - 1) return null;
  const accountId = key.slice(0, sep);
  const symbol = key.slice(sep + 1);
  if (!accountId || !symbol) return null;
  return { accountId, symbol };
}

export type LogbookRealizedDraftInput = {
  transactionType: string;
  quantity: number | null;
  amountEur: number | null;
  fee: number;
  tax: number;
  transactionDate: string;
  excludeEventId?: string | null;
  createdAt?: string | Date | null;
  /** ISO trade currency (form). When ≠ portfolio base, preview is deferred. */
  tradeCurrency?: string | null;
  /** Portfolio base currency (e.g. EUR). */
  portfolioBase?: string | null;
  /**
   * Profile cost method from position-events API (default fifo when omitted).
   * Keep in sync with logbook enrich / reports.
   */
  costBasisMethod?: CostBasisMethod | string | null;
  /** When editing a watch-only import, skip realized preview. */
  externalRef?: string | null;
};

function normalizeCurrencyCodeLocal(code: string | null | undefined): string {
  return code?.trim().toUpperCase() ?? "";
}

/** Pure form/list preview of realized P&L for a draft exit. */
export function computeLogbookRealizedPreview(
  history: RealizedSellEvent[],
  draft: LogbookRealizedDraftInput,
): LogbookRealizedPreview {
  const empty: LogbookRealizedPreview = {
    realized: null,
    status: "unavailable",
    openQty: 0,
    clipped: false,
  };

  if (!isRealizedExitTransactionType(draft.transactionType)) return empty;
  if (isBtcWatchNonRealizingExit(draft.transactionType, draft.externalRef)) {
    return empty;
  }
  if (draft.quantity == null || draft.amountEur == null) return empty;
  if (!draft.transactionDate.trim()) return empty;

  const trade = normalizeCurrencyCodeLocal(draft.tradeCurrency);
  const base = normalizeCurrencyCodeLocal(draft.portfolioBase);
  if (trade && base && trade !== base) {
    return {
      realized: null,
      status: "currency_deferred",
      openQty: 0,
      clipped: false,
    };
  }

  const exitType =
    draft.transactionType === "transfer_out" ? "transfer_out" : "sell";
  const result = previewRealizedSellFromHistory(
    history,
    {
      excludeEventId: draft.excludeEventId ?? null,
      quantity: draft.quantity,
      amountEur: draft.amountEur,
      fee: draft.fee,
      tax: draft.tax,
      transactionDate: draft.transactionDate,
      createdAt: draft.createdAt ?? undefined,
    },
    exitType,
    draft.costBasisMethod ?? "fifo",
  );

  if (result.slice) {
    return {
      realized: logbookRealizedFromSlice(result.slice),
      status: result.clipped ? "clipped" : "ok",
      openQty: result.openQty,
      clipped: result.clipped,
    };
  }

  if (result.noLotsAsOfDate) {
    return {
      realized: null,
      status: "no_lots_as_of_date",
      openQty: result.openQty,
      clipped: false,
    };
  }

  if (result.basisUnknown) {
    return {
      realized: null,
      status: "basis_unknown",
      openQty: result.openQty,
      clipped: result.clipped,
    };
  }

  return {
    realized: null,
    status: "unavailable",
    openQty: result.openQty,
    clipped: result.clipped,
  };
}

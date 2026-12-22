"use client";

import { useEffect, useMemo, useState } from "react";
import { isBtcWatchNonRealizingExit } from "@/lib/captain/btc-watch/btc-watch-map-txs-shared";
import type { CostBasisMethod } from "@/lib/captain/ledger/cost-basis-method-shared";
import {
  buildLogbookPositionEventsQueryKey,
  computeLogbookRealizedPreview,
  type LogbookRealizedPreview,
  parseLogbookPositionEventsQueryKey,
} from "@/lib/captain/reports/logbook-realized-shared";
import {
  isRealizedExitTransactionType,
  type RealizedSellEvent,
} from "@/lib/captain/reports/realized-from-logbook-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

export type UseLogbookRealizedPreviewInput = {
  open: boolean;
  /** Ledger / stock-split / cash forms skip realized. */
  enabled: boolean;
  accountId: string | null | undefined;
  symbol: string | null | undefined;
  transactionType: string;
  quantity: number | null;
  amountEur: number | null;
  fee: number;
  tax: number;
  transactionDate: string;
  /** When editing, exclude this id from history before re-preview. */
  excludeEventId?: string | null;
  /** Form trade currency — when ≠ portfolioBase, realized preview is deferred. */
  tradeCurrency?: string | null;
  portfolioBase?: string | null;
  /** Watch-only import rows do not preview realized P&L. */
  externalRef?: string | null;
};

export type UseLogbookRealizedPreviewResult = {
  isRealizedExit: boolean;
  /** Structured preview (ok / clipped / basis unknown / unavailable). */
  realizedPreview: LogbookRealizedPreview | null;
  positionEventsLoading: boolean;
  /** True when the position-history fetch failed (not empty lots). */
  positionEventsError: boolean;
};

/**
 * Loads position history + profile cost method and computes live realized P&L
 * for the logbook trade sheet (same method as list enrich / reports).
 */
export function useLogbookRealizedPreview(
  input: UseLogbookRealizedPreviewInput,
): UseLogbookRealizedPreviewResult {
  const isRealizedExit =
    isRealizedExitTransactionType(input.transactionType) &&
    !isBtcWatchNonRealizingExit(input.transactionType, input.externalRef);

  const positionEventsQueryKey = useMemo(
    () =>
      buildLogbookPositionEventsQueryKey({
        enabled: input.open && input.enabled && isRealizedExit,
        accountId: input.accountId,
        symbol: input.symbol,
      }),
    [input.open, input.enabled, isRealizedExit, input.accountId, input.symbol],
  );

  const [positionEventsCache, setPositionEventsCache] = useState<{
    key: string;
    events: RealizedSellEvent[];
    costBasisMethod: CostBasisMethod;
    error: boolean;
  } | null>(null);

  useEffect(() => {
    if (positionEventsQueryKey == null) return;

    const parsed = parseLogbookPositionEventsQueryKey(positionEventsQueryKey);
    if (!parsed) return;

    let cancelled = false;
    const params = new URLSearchParams({
      accountId: parsed.accountId,
      symbol: parsed.symbol,
    });
    void fetch(
      withHouseholdPersonQuery(
        `/api/logbook/position-events?${params.toString()}`,
      ),
    )
      .then(async (response) => {
        if (!response.ok) throw new Error("position_events_failed");
        return (await response.json()) as {
          events?: RealizedSellEvent[];
          costBasisMethod?: CostBasisMethod;
        };
      })
      .then((payload) => {
        if (cancelled) return;
        setPositionEventsCache({
          key: positionEventsQueryKey,
          events: Array.isArray(payload.events) ? payload.events : [],
          costBasisMethod:
            payload.costBasisMethod === "average" ? "average" : "fifo",
          error: false,
        });
      })
      .catch(() => {
        if (cancelled) return;
        // Do not write an empty success cache — keep error distinct from no lots.
        setPositionEventsCache({
          key: positionEventsQueryKey,
          events: [],
          costBasisMethod: "fifo",
          error: true,
        });
      });

    return () => {
      cancelled = true;
    };
  }, [positionEventsQueryKey]);

  const cacheMatches =
    positionEventsQueryKey != null &&
    positionEventsCache?.key === positionEventsQueryKey;

  const positionEvents = useMemo((): RealizedSellEvent[] => {
    if (!cacheMatches || positionEventsCache == null) return [];
    if (positionEventsCache.error) return [];
    return positionEventsCache.events;
  }, [cacheMatches, positionEventsCache]);

  const costBasisMethod: CostBasisMethod =
    cacheMatches && positionEventsCache && !positionEventsCache.error
      ? positionEventsCache.costBasisMethod
      : "fifo";

  const positionEventsLoading = positionEventsQueryKey != null && !cacheMatches;
  const positionEventsError = Boolean(
    cacheMatches && positionEventsCache?.error,
  );

  const excludeEventId = input.excludeEventId ?? null;
  const editingCreatedAt =
    excludeEventId != null
      ? positionEvents.find((event) => event.id === excludeEventId)?.createdAt
      : undefined;

  const realizedPreview = useMemo((): LogbookRealizedPreview | null => {
    if (!isRealizedExit) return null;
    if (positionEventsLoading || positionEventsError) return null;
    return computeLogbookRealizedPreview(positionEvents, {
      transactionType: input.transactionType,
      quantity: input.quantity,
      amountEur: input.amountEur,
      fee: input.fee,
      tax: input.tax,
      transactionDate: input.transactionDate,
      excludeEventId,
      createdAt: editingCreatedAt,
      tradeCurrency: input.tradeCurrency,
      portfolioBase: input.portfolioBase,
      costBasisMethod,
      externalRef: input.externalRef,
    });
  }, [
    isRealizedExit,
    positionEventsLoading,
    positionEventsError,
    positionEvents,
    costBasisMethod,
    input.transactionType,
    input.quantity,
    input.amountEur,
    input.fee,
    input.tax,
    input.transactionDate,
    input.tradeCurrency,
    input.portfolioBase,
    input.externalRef,
    excludeEventId,
    editingCreatedAt,
  ]);

  return {
    isRealizedExit,
    realizedPreview,
    positionEventsLoading,
    positionEventsError,
  };
}

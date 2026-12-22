"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useFleetCopy } from "@/hooks/use-fleet-copy";
import { invalidateCaptainBarStats } from "@/lib/captain/bridge/bar-stats-query-shared";
import { postFleetRebuild } from "@/lib/captain/fleet/fleet-api-client";
import {
  fetchFleetFundamentalsClient,
  fetchFleetPositionClient,
} from "@/lib/captain/fleet/fleet-position-client-shared";
import { postPositionHistoryExtend } from "@/lib/captain/fleet/fleet-position-history-extend-client-shared";
import type { PositionSheetData } from "@/lib/captain/fleet/fleet-position-shared";
import type { FleetRow } from "@/lib/captain/fleet/fleet-shared";
import { assetClassSupportsFundamentals } from "@/lib/captain/fundamentals/fundamentals-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";

type UseFleetPositionSheetOptions = {
  onRebuilt?: () => void | Promise<void>;
};

export function useFleetPositionSheet(options?: UseFleetPositionSheetOptions) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const onRebuilt = options?.onRebuilt;
  const fleetCopy = useFleetCopy();
  const { toastCaptainError } = useCaptainErrorToast();
  const [selected, setSelected] = useState<FleetRow | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetData, setSheetData] = useState<PositionSheetData | null>(null);
  const [loadingSheet, setLoadingSheet] = useState(false);
  const [rebuildingFleet, setRebuildingFleet] = useState(false);
  const [extendingHistory, setExtendingHistory] = useState(false);
  /** Guards deferred fundamentals against out-of-order position opens. */
  const openGenerationRef = useRef(0);
  const extendingHistoryRef = useRef(false);
  const extendAttemptedRef = useRef(false);

  // Warm the lazy position-sheet chunk (recharts) after Fleet paints.
  useEffect(() => {
    let cancelled = false;
    const warm = () => {
      if (cancelled) return;
      void import("@/components/captain/fleet/fleet-position-sheet");
    };
    if (typeof requestIdleCallback === "function") {
      const handle = requestIdleCallback(warm);
      return () => {
        cancelled = true;
        cancelIdleCallback(handle);
      };
    }
    const handle = window.setTimeout(warm, 1_200);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, []);

  const openPosition = useCallback(async (row: FleetRow) => {
    const generation = ++openGenerationRef.current;
    extendingHistoryRef.current = false;
    extendAttemptedRef.current = false;
    setExtendingHistory(false);
    setSelected(row);
    setSheetOpen(true);
    setSheetData(null);
    // Only clear loading for this generation — a newer open owns the flag.
    await withBusy(
      setLoadingSheet,
      async () => {
        const data = await fetchFleetPositionClient({
          symbol: row.symbol,
          assetClass: row.assetClass,
          accountId: row.accountId,
          pricingTicker: row.pricingTicker,
        });
        if (openGenerationRef.current !== generation) return;
        setSheetData(data);

        // Deferred live fundamentals — does not block chart / transactions.
        if (assetClassSupportsFundamentals(row.assetClass)) {
          void fetchFleetFundamentalsClient({
            symbol: row.symbol,
            assetClass: row.assetClass,
            pricingTicker: row.pricingTicker,
          }).then((fundamentals) => {
            if (fundamentals == null) return;
            if (openGenerationRef.current !== generation) return;
            setSheetData((prev) => (prev ? { ...prev, fundamentals } : prev));
          });
        }
      },
      { shouldClear: () => openGenerationRef.current === generation },
    );
  }, []);

  const reloadPositionQuiet = useCallback(async () => {
    if (!selected) return;
    const generation = openGenerationRef.current;
    try {
      const data = await fetchFleetPositionClient({
        symbol: selected.symbol,
        assetClass: selected.assetClass,
        accountId: selected.accountId,
        pricingTicker: selected.pricingTicker,
      });
      if (openGenerationRef.current !== generation) return;
      setSheetData((prev) =>
        prev
          ? {
              ...prev,
              priceHistory: data.priceHistory,
              chartEvents: data.chartEvents,
              transactions: data.transactions,
            }
          : data,
      );
    } catch {
      // Quiet — the 90-day / stored tape stays on screen.
    }
  }, [selected]);

  const extendPositionHistory = useCallback(async () => {
    if (
      !selected ||
      extendingHistoryRef.current ||
      extendAttemptedRef.current
    ) {
      return;
    }
    const generation = openGenerationRef.current;
    const row = selected;
    extendingHistoryRef.current = true;
    await withBusy(
      setExtendingHistory,
      async () => {
        try {
          const result = await postPositionHistoryExtend({
            symbol: row.symbol,
            assetClass: row.assetClass,
            pricingTicker: row.pricingTicker,
          });
          if (openGenerationRef.current !== generation) return;
          extendAttemptedRef.current = true;
          if (result.inserted > 0) await reloadPositionQuiet();
        } catch {
          // Quiet — holding range already shows the stored tape + whisper.
        }
      },
      { shouldClear: () => openGenerationRef.current === generation },
    );
    if (openGenerationRef.current === generation) {
      extendingHistoryRef.current = false;
    }
  }, [reloadPositionQuiet, selected]);

  const rebuildFromLogbook = useCallback(async () => {
    await withBusy(setRebuildingFleet, async () => {
      try {
        await postFleetRebuild({ backfill: true });
        toast.success(fleetCopy.table.rebuiltFromLogbook);
        invalidateCaptainBarStats(queryClient);
        router.refresh();
        await onRebuilt?.();
        if (selected) await openPosition(selected);
      } catch (error) {
        toastCaptainError(fleetCopy.table.couldNotRebuild, error);
      }
    });
  }, [
    fleetCopy,
    onRebuilt,
    openPosition,
    queryClient,
    router,
    selected,
    toastCaptainError,
  ]);

  return {
    selected,
    sheetOpen,
    sheetData,
    loadingSheet,
    rebuildingFleet,
    extendingHistory,
    setSheetOpen,
    setSelected,
    openPosition,
    rebuildFromLogbook,
    extendPositionHistory,
  };
}

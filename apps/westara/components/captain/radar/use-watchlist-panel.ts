"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useRadarCopy } from "@/hooks/use-radar-copy";
import { useWarRoomCopy } from "@/hooks/use-war-room-copy";
import { useWatchlistRefresh } from "@/hooks/use-watchlist-refresh";
import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import {
  buildPlanUpgradeRescuePanel,
  type PlanUpgradeRescuePanel,
  parseQuotaUsageFromMessage,
  planUpgradeRescueFromApiError,
} from "@/lib/billing/plan-upgrade-rescue-shared";
import type { StockIntelligenceResult } from "@/lib/captain/ai/ai-intelligence-shared";
import { fetchStockIntelligence } from "@/lib/captain/ai/stock-intelligence-client-shared";
import { isGrokTradingHeavyEnabled } from "@/lib/captain/integrations/xai-integration-shared";
import {
  applyScanResultsToWatchlistRows,
  pickWatchlistBatchSymbols,
  presentWatchlistRows,
  selectVisibleForShortlist,
  type WatchlistListFilter,
  type WatchlistListSort,
  watchlistFilterCounts,
} from "@/lib/captain/radar/watchlist-list-shared";
import type { WatchlistRow } from "@/lib/captain/radar/watchlist-shared";
import { toggleWatchlistShortlist } from "@/lib/captain/radar/watchlist-shortlist-shared";
import {
  listFreshWatchlistStockScanTimestamps,
  readWatchlistStockScanCache,
  writeWatchlistStockScanCache,
} from "@/lib/captain/radar/watchlist-stock-scan-cache-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";

/** Watchlist panel state and handlers (moved verbatim from WatchlistPanel). */
export function useWatchlistPanel({
  initialRows,
}: {
  initialRows: WatchlistRow[];
}) {
  const copy = useRadarCopy();
  const warCopy = useWarRoomCopy();
  const { toastCaptainError } = useCaptainErrorToast();
  const formatLocale = useFormatLocale();
  const useHeavyForTrading = isGrokTradingHeavyEnabled();
  const [rows, setRows] = useState(initialRows);
  const refreshWatchlist = useWatchlistRefresh({ onRows: setRows });
  const [symbol, setSymbol] = useState("");
  const [assetClass, setAssetClass] = useState("us_equity");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  /** Mobile: collapse add form when list has rows; always open when empty. */
  const [addOpen, setAddOpen] = useState(() => initialRows.length === 0);
  const symbolInputRef = useRef<HTMLInputElement>(null);
  const [quotaRescue, setQuotaRescue] = useState<PlanUpgradeRescuePanel | null>(
    null,
  );
  const [scanSymbols, setScanSymbols] = useState<string[]>([]);
  const [scanOpen, setScanOpen] = useState(false);
  const [scanMode, setScanMode] = useState<"full" | "pulse">("full");
  const [scanPrefetchLoading, setScanPrefetchLoading] = useState(false);
  const [scanPrefetchResults, setScanPrefetchResults] = useState<
    StockIntelligenceResult[] | null
  >(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [momentumRefreshing, setMomentumRefreshing] = useState(false);
  const [listFilter, setListFilter] = useState<WatchlistListFilter>("all");
  const [listSort, setListSort] = useState<WatchlistListSort>("symbol");
  const [scanTimestamps, setScanTimestamps] = useState<Record<string, string>>(
    () => {
      const fromSession = listFreshWatchlistStockScanTimestamps();
      const merged = { ...fromSession };
      for (const row of initialRows) {
        if (row.lastDeepScanAt) {
          merged[row.symbol.toUpperCase()] = row.lastDeepScanAt;
        }
      }
      return merged;
    },
  );

  const filterCounts = useMemo(() => watchlistFilterCounts(rows), [rows]);
  const displayedRows = useMemo(
    () =>
      presentWatchlistRows(rows, {
        filter: listFilter,
        sort: listSort,
      }),
    [rows, listFilter, listSort],
  );

  /** Mobile collapses when list has rows; desktop always shows form (CSS). */
  const addFormVisibleMobile = addOpen || rows.length === 0;
  const hasBatchExtras = filterCounts.stale > 0 || displayedRows.length > 0;

  useEffect(() => {
    if (!addOpen) return;
    const id = window.setTimeout(() => {
      if (window.matchMedia("(max-width: 767px)").matches) {
        symbolInputRef.current?.focus();
      }
    }, 50);
    return () => window.clearTimeout(id);
  }, [addOpen]);

  function applyScansToRows(
    results: StockIntelligenceResult[],
    scannedAt: string,
  ) {
    for (const result of results) {
      writeWatchlistStockScanCache(result, scannedAt);
      setScanTimestamps((prev) => ({
        ...prev,
        [result.symbol.toUpperCase()]: scannedAt,
      }));
    }
    setRows((prev) =>
      applyScanResultsToWatchlistRows(prev, results, scannedAt),
    );
    void refreshWatchlist();
  }

  async function openDeepScan(
    symbols: string[],
    mode: "full" | "pulse" = "full",
  ) {
    const list = symbols.map((s) => s.trim().toUpperCase()).filter(Boolean);
    if (list.length === 0) {
      toast.message(copy.watchlist.toasts.shortlistEmpty);
      return;
    }

    let allCached = true;
    for (const sym of list) {
      const row = rows.find((r) => r.symbol.toUpperCase() === sym);
      if (row?.lastScanResult && row.lastDeepScanAt) {
        writeWatchlistStockScanCache(row.lastScanResult, row.lastDeepScanAt);
        setScanTimestamps((prev) => ({
          ...prev,
          [sym]: row.lastDeepScanAt as string,
        }));
        continue;
      }
      const cached = readWatchlistStockScanCache(sym);
      if (cached) {
        setScanTimestamps((prev) => ({
          ...prev,
          [cached.result.symbol.toUpperCase()]: cached.scannedAt,
        }));
      } else {
        allCached = false;
      }
    }

    // Re-check after seeding from DB rows
    allCached = list.every(
      (sym) =>
        readWatchlistStockScanCache(sym) != null ||
        rows.some(
          (r) =>
            r.symbol.toUpperCase() === sym &&
            r.lastScanResult != null &&
            r.lastDeepScanAt != null,
        ),
    );

    setScanMode(mode);
    setScanSymbols(list);
    setScanPrefetchResults(null);
    setScanPrefetchLoading(!allCached);
    setScanOpen(true);

    if (allCached) return;

    // Auto-run from the click handler (no setState-in-effect).
    await withBusy(setScanPrefetchLoading, async () => {
      try {
        const response = await fetchStockIntelligence({
          symbols: list,
          includePortfolioContext: true,
          useHeavyForTrading: mode === "pulse" ? false : useHeavyForTrading,
          mode: mode === "pulse" ? "pulse" : "full",
        });
        if (!response.ok) {
          toast.error(
            response.body.error ??
              (mode === "pulse"
                ? copy.watchlist.toasts.pulseFailed
                : copy.watchlist.toasts.scanFailed),
          );
          return;
        }
        const now = new Date().toISOString();
        applyScansToRows(response.results, now);
        setScanPrefetchResults(response.results);
        toast.success(
          mode === "pulse"
            ? copy.watchlist.toasts.pulseReady
            : copy.watchlist.toasts.scanReady,
          {
            description:
              response.results.length > 1
                ? copy.watchlist.toasts.shortlistReady(response.results.length)
                : response.results[0]?.symbol,
          },
        );
      } catch (err) {
        toast.error(
          err instanceof Error
            ? err.message
            : mode === "pulse"
              ? copy.watchlist.toasts.pulseFailed
              : copy.watchlist.toasts.scanFailed,
        );
      }
    });
  }

  function pulseBatch(filter: "unscanned" | "stale") {
    const symbols = pickWatchlistBatchSymbols(rows, { filter });
    if (symbols.length === 0) {
      toast.message(copy.watchlist.batchEmpty);
      return;
    }
    setSelected(symbols);
    void openDeepScan(symbols, "pulse");
  }

  function selectVisible() {
    const next = selectVisibleForShortlist(displayedRows);
    if (next.length === 0) {
      toast.message(copy.watchlist.batchEmpty);
      return;
    }
    setSelected(next);
  }

  async function refreshMomentum() {
    if (momentumRefreshing) return;
    await withBusy(setMomentumRefreshing, async () => {
      try {
        const data = await captainFetchJson<{ message?: string }>(
          "/api/momentum/scan",
          { method: "POST" },
        );
        toast.success(copy.watchlist.toasts.momentumReady, {
          description: data.message,
        });
        void refreshWatchlist();
      } catch (err) {
        toastCaptainError(copy.watchlist.toasts.momentumFailed, err);
      }
    });
  }

  function toggleSelect(sym: string) {
    const { next, rejected } = toggleWatchlistShortlist(selected, sym);
    if (rejected) {
      toast.message(copy.watchlist.shortlistFull);
      return;
    }
    setSelected(next);
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = symbol.trim();
    if (!trimmed) return;

    await withBusy(setSaving, async () => {
      try {
        const data = await captainFetchJson<{
          row?: WatchlistRow;
          error?: string;
          code?: string;
          quota?: string;
        }>("/api/watchlist", {
          method: "POST",
          body: JSON.stringify({
            symbol: trimmed,
            assetClass,
            notes: notes.trim() || null,
          }),
        });
        setQuotaRescue(null);
        if (!data.row) {
          toast.error(copy.watchlist.toasts.watchlist, {
            description: "Watchlist response missing row",
          });
          return;
        }

        const addedRow = data.row;
        setRows((prev) => {
          const without = prev.filter((r) => r.symbol !== addedRow.symbol);
          return [...without, addedRow].sort((a, b) =>
            a.symbol.localeCompare(b.symbol),
          );
        });
        setSymbol("");
        setNotes("");
        setAddOpen(false);
        toast.success(copy.watchlist.toasts.added, {
          description: data.row?.symbol,
        });
        void refreshWatchlist();
      } catch (err) {
        if (err instanceof CaptainFetchError) {
          const rescue = planUpgradeRescueFromApiError({
            error: err.message,
            code: err.code,
            quota: err.quota,
          });
          if (rescue) {
            const parsed = parseQuotaUsageFromMessage(err.message);
            setQuotaRescue(
              buildPlanUpgradeRescuePanel({
                kind: rescue.kind,
                used: parsed?.used ?? rows.length,
                limit: parsed?.limit ?? rows.length,
              }),
            );
          }
        }
        toastCaptainError(copy.watchlist.toasts.watchlist, err, {
          fallbackMessage: copy.watchlist.toasts.tryAgain,
        });
      }
    });
  }

  async function handleRemove(id: string, sym: string) {
    const previous = rows;
    setRows((prev) => prev.filter((r) => r.id !== id));
    setSelected((prev) => prev.filter((s) => s !== sym.toUpperCase()));
    try {
      await captainFetchJson(`/api/watchlist/${id}`, { method: "DELETE" });
      toast.success(copy.watchlist.toasts.removed, { description: sym });
      void refreshWatchlist();
    } catch (err) {
      setRows(previous);
      toastCaptainError(copy.watchlist.toasts.removeFailed, err);
    }
  }

  return {
    copy,
    warCopy,
    formatLocale,
    rows,
    symbol,
    setSymbol,
    assetClass,
    setAssetClass,
    notes,
    setNotes,
    saving,
    setAddOpen,
    symbolInputRef,
    quotaRescue,
    setQuotaRescue,
    scanSymbols,
    scanOpen,
    setScanOpen,
    scanMode,
    scanPrefetchLoading,
    setScanPrefetchLoading,
    scanPrefetchResults,
    setScanPrefetchResults,
    selected,
    setSelected,
    momentumRefreshing,
    listFilter,
    setListFilter,
    listSort,
    setListSort,
    scanTimestamps,
    setScanTimestamps,
    filterCounts,
    displayedRows,
    addFormVisibleMobile,
    hasBatchExtras,
    applyScansToRows,
    openDeepScan,
    pulseBatch,
    selectVisible,
    refreshMomentum,
    toggleSelect,
    handleAdd,
    handleRemove,
  };
}

export type WatchlistPanelState = ReturnType<typeof useWatchlistPanel>;

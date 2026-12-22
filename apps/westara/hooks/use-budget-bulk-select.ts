"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useLocalizeCaptainError } from "@/hooks/use-captain-error-toast";
import { extractCaptainErrorMeta } from "@/lib/api/captain-error-toast-shared";
import {
  type BudgetBulkCheckState,
  type BudgetBulkDeleteOutcome,
  type BudgetBulkPreviewRow,
  type BudgetBulkResultKind,
  type BudgetBulkSummary,
  budgetBulkCheckState,
  classifyBudgetBulkOutcome,
  previewBudgetBulkSelection,
  pruneBudgetBulkSelection,
  runBudgetBulkDelete,
  selectBudgetBulkRange,
  setBudgetBulkIds,
  summarizeBudgetBulkSelection,
  toggleBudgetBulkId,
} from "@/lib/captain/budget/budget-bulk-delete-shared";
import { bulkDeleteBudgetTransactionsClient } from "@/lib/captain/budget/budget-transactions-client-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";
import { toast } from "@/lib/captain/toast/captain-toast";

export type BudgetBulkPhase = "closed" | "confirm" | "running" | "result";

export type BudgetBulkResult = {
  kind: BudgetBulkResultKind;
  total: number;
  deletedCount: number;
  remainingCount: number;
  unverifiedCount: number;
  message: string;
};

/** How many bookings the confirm lists by name. */
export const BUDGET_BULK_PREVIEW_LIMIT = 5;

/** Longest wait for one loaded page to show up in the list. */
const LOAD_ALL_COMMIT_WAIT_MS = 4000;

type UseBudgetBulkSelectArgs = {
  /** Select mode needs a desktop table. */
  enabled: boolean;
  /** Every row the filters let through, all pages. */
  rows: readonly BudgetTransactionRow[];
  /** Rows on the page the table shows now. */
  pageRows: readonly BudgetTransactionRow[];
  hasMore: boolean;
  nextCursor: string | null;
  loadingMore: boolean;
  /** `keepPage` stops the list from jumping to its last page while loading all. */
  loadMore: (options?: { keepPage?: boolean }) => Promise<void>;
  removeRows: (ids: readonly string[]) => void;
  /** Reload from the server (used when counts are not exact). */
  refresh: () => void;
  onLeave: () => void;
  /** Label, date and amount of one row for the confirm preview. */
  describeRow: (row: BudgetTransactionRow) => Omit<BudgetBulkPreviewRow, "id">;
};

export function useBudgetBulkSelect({
  enabled,
  rows,
  pageRows,
  hasMore,
  nextCursor,
  loadingMore,
  loadMore,
  removeRows,
  refresh,
  onLeave,
  describeRow,
}: UseBudgetBulkSelectArgs) {
  const t = useTranslations("budget.bulkDelete");
  const tError = useTranslations("common.error");
  const localizeError = useLocalizeCaptainError();
  const [active, setActive] = useState(false);
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set());
  const [phase, setPhase] = useState<BudgetBulkPhase>("closed");
  const [snapshot, setSnapshot] = useState<{
    ids: string[];
    summary: BudgetBulkSummary;
    preview: BudgetBulkPreviewRow[];
    previewMore: number;
  } | null>(null);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [result, setResult] = useState<BudgetBulkResult | null>(null);
  const [loadingAll, setLoadingAll] = useState(false);
  const [loadAllFailed, setLoadAllFailed] = useState(false);
  const [selectAllPending, setSelectAllPending] = useState(false);
  const cancelLoadRef = useRef(false);
  // The load-all loop reads the list state after each page committed.
  const latestRef = useRef({ hasMore, nextCursor, loadMore });
  useEffect(() => {
    latestRef.current = { hasMore, nextCursor, loadMore };
  });
  const anchorRef = useRef<string | null>(null);
  const runningRef = useRef(false);

  const isActive = enabled && active;
  const visibleIds = useMemo(() => new Set(rows.map((row) => row.id)), [rows]);
  // Selection is always a subset of what is on screen.
  const selected = useMemo(
    () => pruneBudgetBulkSelection(picked, visibleIds),
    [picked, visibleIds],
  );
  const summary = useMemo(
    () => summarizeBudgetBulkSelection(rows, selected),
    [rows, selected],
  );
  const pageIds = useMemo(() => pageRows.map((row) => row.id), [pageRows]);
  const pageState: BudgetBulkCheckState = budgetBulkCheckState(
    selected,
    pageIds,
  );
  const allState: BudgetBulkCheckState = budgetBulkCheckState(
    selected,
    rows.map((row) => row.id),
  );

  /** Click toggles one row. Shift-click ticks (or unticks) the range from the last click. */
  // Once the last page is in, tick every loaded row.
  if (selectAllPending && !loadingMore) {
    setSelectAllPending(false);
    setPicked(new Set(rows.map((row) => row.id)));
  }

  const toggleRow = useCallback(
    (id: string, range = false) => {
      const anchor = anchorRef.current;
      anchorRef.current = id;
      setPicked((prev) => {
        if (range && anchor && anchor !== id) {
          return selectBudgetBulkRange(
            prev,
            pageIds,
            anchor,
            id,
            !prev.has(id),
          );
        }
        return toggleBudgetBulkId(prev, id);
      });
    },
    [pageIds],
  );

  const togglePage = useCallback(() => {
    setPicked((prev) => {
      const current = pruneBudgetBulkSelection(prev, visibleIds);
      return setBudgetBulkIds(
        current,
        pageIds,
        budgetBulkCheckState(current, pageIds) !== "all",
      );
    });
  }, [pageIds, visibleIds]);

  const selectAllMatching = useCallback(() => {
    setPicked(new Set(rows.map((row) => row.id)));
  }, [rows]);

  const clearSelection = useCallback(() => setPicked(new Set()), []);

  const enter = useCallback(() => {
    if (enabled) setActive(true);
  }, [enabled]);

  const leave = useCallback(() => {
    setActive(false);
    setPicked(new Set());
    cancelLoadRef.current = true;
    setLoadingAll(false);
    setLoadAllFailed(false);
    onLeave();
  }, [onLeave]);

  // Esc leaves select mode (dialogs and inputs handle their own Esc first).
  useEffect(() => {
    if (!isActive || phase !== "closed") return;
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.closest("input, textarea, select, [role='dialog']") ||
          target.isContentEditable)
      ) {
        return;
      }
      leave();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isActive, leave, phase]);

  // Leaving the desktop layout ends select mode.
  const [prevEnabled, setPrevEnabled] = useState(enabled);
  const [leaveOnDrop, setLeaveOnDrop] = useState(false);
  if (prevEnabled !== enabled) {
    setPrevEnabled(enabled);
    if (!enabled) {
      // Same cleanup as an explicit leave, including the date range (onLeave).
      if (active) setLeaveOnDrop(true);
      setActive(false);
      setPicked(new Set());
      setLoadingAll(false);
    }
  }
  if (leaveOnDrop && enabled) setLeaveOnDrop(false);
  useEffect(() => {
    if (!leaveOnDrop) return;
    onLeave();
  }, [leaveOnDrop, onLeave]);

  const startLoadAll = useCallback(async () => {
    if (!latestRef.current.hasMore) {
      selectAllMatching();
      return;
    }
    cancelLoadRef.current = false;
    setLoadAllFailed(false);
    setLoadingAll(true);
    let failed = false;
    let last: string | null = null;
    // One page at a time through the cursor API, until the cap is gone.
    while (!cancelLoadRef.current) {
      const cursor = latestRef.current.nextCursor;
      if (!latestRef.current.hasMore) break;
      if (!cursor || cursor === last) {
        failed = true;
        break;
      }
      last = cursor;
      await latestRef.current.loadMore({ keepPage: true });
      // Wait for the page to commit. A cursor that never moves means it failed.
      let waited = 0;
      while (
        !cancelLoadRef.current &&
        latestRef.current.hasMore &&
        latestRef.current.nextCursor === last &&
        waited < LOAD_ALL_COMMIT_WAIT_MS
      ) {
        await new Promise((resolve) => setTimeout(resolve, 20));
        waited += 20;
      }
    }
    setLoadingAll(false);
    if (cancelLoadRef.current) return;
    if (failed) setLoadAllFailed(true);
    else setSelectAllPending(true);
  }, [selectAllMatching]);

  const cancelLoadAll = useCallback(() => {
    cancelLoadRef.current = true;
  }, []);

  const requestDelete = useCallback(() => {
    if (selected.size === 0 || runningRef.current) return;
    const preview = previewBudgetBulkSelection(
      rows,
      selected,
      BUDGET_BULK_PREVIEW_LIMIT,
    );
    setSnapshot({
      ids: [...selected],
      summary,
      preview: preview.rows.map((row) => ({ id: row.id, ...describeRow(row) })),
      previewMore: preview.more,
    });
    setResult(null);
    setPhase("confirm");
  }, [describeRow, rows, selected, summary]);

  const closeDialog = useCallback(() => {
    if (runningRef.current) return;
    setPhase("closed");
    setResult(null);
    setSnapshot(null);
  }, []);

  const errorText = useCallback(
    (error: unknown) => {
      const meta = extractCaptainErrorMeta(error, t("defaultError"));
      if (meta.isNetworkFailure) return tError("network");
      return localizeError(meta.message, meta.code);
    },
    [localizeError, t, tError],
  );

  const execute = useCallback(
    async (ids: string[]) => {
      if (runningRef.current || ids.length === 0) return;
      runningRef.current = true;
      setPhase("running");
      setProgress({ done: 0, total: ids.length });
      let outcome: BudgetBulkDeleteOutcome;
      try {
        outcome = await runBudgetBulkDelete(
          ids,
          (chunk) => bulkDeleteBudgetTransactionsClient(chunk),
          { onProgress: (done, total) => setProgress({ done, total }) },
        );
      } finally {
        runningRef.current = false;
      }
      const kind = classifyBudgetBulkOutcome(outcome);
      if (outcome.deletedIds.length > 0) removeRows(outcome.deletedIds);
      if (kind !== "success") refresh();
      // Whatever is still in the book stays selected so a retry is one click.
      setPicked(new Set([...outcome.remainingIds, ...outcome.unverifiedIds]));
      if (kind === "success") {
        toast.success(t("successToast", { count: outcome.deletedCount }));
        setPhase("closed");
        setSnapshot(null);
        return;
      }
      setSnapshot((prev) =>
        prev
          ? {
              ...prev,
              ids: [...outcome.remainingIds, ...outcome.unverifiedIds],
            }
          : prev,
      );
      setResult({
        kind,
        total: ids.length,
        deletedCount: outcome.deletedCount,
        remainingCount: outcome.remainingIds.length,
        unverifiedCount: outcome.unverifiedIds.length,
        message: outcome.error != null ? errorText(outcome.error) : "",
      });
      setPhase("result");
    },
    [errorText, refresh, removeRows, t],
  );

  const confirmDelete = useCallback(() => {
    if (snapshot) void execute(snapshot.ids);
  }, [execute, snapshot]);

  const retryRemaining = useCallback(() => {
    if (!snapshot) return;
    const ids = snapshot.ids;
    setResult(null);
    void execute(ids);
  }, [execute, snapshot]);

  return {
    active: isActive,
    enter,
    leave,
    selected,
    selectedCount: selected.size,
    summary,
    pageState,
    allState,
    toggleRow,
    togglePage,
    selectAllMatching,
    clearSelection,
    startLoadAll,
    cancelLoadAll,
    loadingAll,
    loadAllFailed,
    phase,
    snapshot,
    progress,
    result,
    requestDelete,
    closeDialog,
    confirmDelete,
    retryRemaining,
  };
}

export type BudgetBulkSelect = ReturnType<typeof useBudgetBulkSelect>;

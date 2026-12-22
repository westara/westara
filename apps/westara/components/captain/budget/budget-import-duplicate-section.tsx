"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { CaptainConfirmDialog } from "@/components/captain/captain-confirm-dialog";
import { Button } from "@/components/ui/button";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { BANK_CSV_MAX_IMPORT_ROWS } from "@/lib/captain/ai/bank-csv-types-shared";
import {
  type BudgetDuplicateListPair,
  budgetDuplicateBulkApplyPlan,
  defaultBudgetDuplicateSelection,
} from "@/lib/captain/budget/budget-duplicate-finder-shared";
import { budgetInboxPayeeDisplay } from "@/lib/captain/budget/budget-inbox-payee-display-shared";
import type { BudgetSpendMonth } from "@/lib/captain/budget/budget-period-shared";
import {
  bulkDeleteBudgetTransactionsInChunks,
  listBudgetDuplicatePairsClient,
  moveBudgetTransactionsClient,
} from "@/lib/captain/budget/budget-transactions-client-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

const CHECKBOX_CLASS =
  "size-5 shrink-0 rounded border-border accent-[var(--captain-gold)]";

type RangeMode = "period" | "year";

function isoDate(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function budgetImportDuplicateRange(
  year: number,
  month: BudgetSpendMonth,
  mode: RangeMode,
): { from: string; toExclusive: string } {
  if (mode === "year" || month === "all") {
    return { from: isoDate(year, 1, 1), toExclusive: isoDate(year + 1, 1, 1) };
  }
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;
  return {
    from: isoDate(year, month, 1),
    toExclusive: isoDate(nextYear, nextMonth, 1),
  };
}

function errorCode(err: unknown): string | undefined {
  if (err && typeof err === "object" && "code" in err) {
    const code = (err as { code?: unknown }).code;
    return typeof code === "string" ? code : undefined;
  }
  return undefined;
}

export function BudgetImportDuplicateSection({
  open,
  year,
  month,
  accountId,
  onChanged,
  onBusyChange,
  onDialogOpenChange,
  onSummaryChange,
}: {
  open: boolean;
  year: number;
  month: BudgetSpendMonth;
  accountId?: string | null;
  onChanged?: () => void;
  onBusyChange?: (busy: boolean) => void;
  onDialogOpenChange?: (open: boolean) => void;
  onSummaryChange?: (summary: { count: number; loading: boolean }) => void;
}) {
  const copy = useBudgetCopy().reconcileSheet;
  const formCancel = useBudgetCopy().form.cancel;
  const inbox = useBudgetCopy().inbox;
  const { flowActual } = useFormatBaseMoney();
  const { toastCaptainError } = useCaptainErrorToast();
  const [rangeMode, setRangeMode] = useState<RangeMode>(
    month === "all" ? "year" : "period",
  );
  const [busy, setBusy] = useState(false);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [scanned, setScanned] = useState(0);
  const [pairs, setPairs] = useState<BudgetDuplicateListPair[]>([]);
  const [selected, setSelected] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [confirm, setConfirm] = useState<
    | { kind: "move"; ids: string[]; accountId: string; accountName: string }
    | { kind: "delete"; ids: string[] }
    | { kind: "apply" }
    | null
  >(null);

  const range = useMemo(
    () => budgetImportDuplicateRange(year, month, rangeMode),
    [month, rangeMode, year],
  );
  const rangeKey = `${range.from}:${range.toExclusive}:${accountId ?? ""}`;
  const loading = open && loadedKey !== rangeKey;

  const applyList = useCallback(
    (result: { pairs: BudgetDuplicateListPair[]; scanned: number }) => {
      setPairs(result.pairs);
      setScanned(result.scanned);
      setSelected(new Set(defaultBudgetDuplicateSelection(result.pairs)));
      setLoadedKey(rangeKey);
    },
    [rangeKey],
  );

  const load = useCallback(async () => {
    if (!open) return;
    try {
      applyList(
        await listBudgetDuplicatePairsClient({
          from: range.from,
          toExclusive: range.toExclusive,
          accountId,
        }),
      );
    } catch (err) {
      toastCaptainError(copy.toastFailed, err);
    }
  }, [
    accountId,
    applyList,
    copy.toastFailed,
    open,
    range.from,
    range.toExclusive,
    toastCaptainError,
  ]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void listBudgetDuplicatePairsClient({
      from: range.from,
      toExclusive: range.toExclusive,
      accountId,
    })
      .then((result) => {
        if (cancelled) return;
        applyList(result);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        toastCaptainError(copy.toastFailed, err);
        setLoadedKey(rangeKey);
      });
    return () => {
      cancelled = true;
    };
  }, [
    accountId,
    applyList,
    copy.toastFailed,
    open,
    range.from,
    range.toExclusive,
    rangeKey,
    toastCaptainError,
  ]);

  useEffect(() => {
    onBusyChange?.(busy || loading);
  }, [busy, loading, onBusyChange]);

  useEffect(() => {
    onSummaryChange?.({ count: pairs.length, loading });
  }, [loading, onSummaryChange, pairs.length]);

  useEffect(() => {
    onDialogOpenChange?.(confirm != null);
  }, [confirm, onDialogOpenChange]);

  const selectedPairs = useMemo(
    () => pairs.filter((pair) => selected.has(`${pair.keepId}:${pair.dropId}`)),
    [pairs, selected],
  );
  const applyPlan = useMemo(
    () => budgetDuplicateBulkApplyPlan(selectedPairs),
    [selectedPairs],
  );

  function pairKey(pair: BudgetDuplicateListPair): string {
    return `${pair.keepId}:${pair.dropId}`;
  }

  function toggle(pair: BudgetDuplicateListPair) {
    const key = pairKey(pair);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  async function runDelete(ids: string[]) {
    if (ids.length === 0) return;
    await withBusy(setBusy, async () => {
      try {
        const deleted = await bulkDeleteBudgetTransactionsInChunks(
          ids,
          BANK_CSV_MAX_IMPORT_ROWS,
        );
        setConfirm(null);
        toast.success(copy.toastWiped(deleted));
        onChanged?.();
        await load();
      } catch (err) {
        toastCaptainError(copy.toastWipeFailed, err);
      }
    });
  }

  async function runMove(ids: string[], accountId: string) {
    if (ids.length === 0) return;
    await withBusy(setBusy, async () => {
      try {
        const moved = await moveBudgetTransactionsClient(ids, accountId);
        setConfirm(null);
        toast.success(copy.toastMoved(moved));
        onChanged?.();
        await load();
      } catch (err) {
        if (errorCode(err) === "IMPORT_HASH_CONFLICT") {
          toastCaptainError(copy.hashConflict, err);
        } else {
          toastCaptainError(copy.toastMoveFailed, err);
        }
      }
    });
  }

  async function applySelected() {
    const { deleteIds } = applyPlan;
    await withBusy(setBusy, async () => {
      try {
        const deleted =
          deleteIds.length > 0
            ? await bulkDeleteBudgetTransactionsInChunks(
                deleteIds,
                BANK_CSV_MAX_IMPORT_ROWS,
              )
            : 0;
        setConfirm(null);
        if (deleteIds.length > 0) {
          toast.success(copy.toastWiped(deleted));
        }
        onChanged?.();
        await load();
      } catch (err) {
        toastCaptainError(copy.toastFailed, err);
      }
    });
  }

  const showPeriodToggle = month !== "all";
  const hasPairs = pairs.length > 0;

  return (
    <section
      className="space-y-3"
      data-testid="budget-import-twins"
      aria-labelledby="budget-import-twins-title"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h3
            id="budget-import-twins-title"
            className="captain-type-body font-medium text-foreground"
          >
            {copy.importTwinsTitle}
          </h3>
          <p className="captain-type-meta text-muted-foreground">
            {loading
              ? copy.emptyWaiting
              : hasPairs
                ? copy.importTwinsDescription(pairs.length, scanned)
                : copy.importTwinsEmpty}
          </p>
        </div>
        {showPeriodToggle ? (
          <div className="flex gap-1 rounded-md border border-border/70 p-0.5">
            <button
              type="button"
              data-testid="budget-import-twins-range-period"
              className={cn(
                "captain-touch captain-focus-ring rounded-sm px-3 captain-type-meta",
                rangeMode === "period"
                  ? "bg-muted font-medium text-foreground"
                  : "text-muted-foreground",
              )}
              aria-pressed={rangeMode === "period"}
              onClick={() => setRangeMode("period")}
            >
              {copy.rangePeriod}
            </button>
            <button
              type="button"
              data-testid="budget-import-twins-range-year"
              className={cn(
                "captain-touch captain-focus-ring rounded-sm px-3 captain-type-meta",
                rangeMode === "year"
                  ? "bg-muted font-medium text-foreground"
                  : "text-muted-foreground",
              )}
              aria-pressed={rangeMode === "year"}
              onClick={() => setRangeMode("year")}
            >
              {copy.rangeYear}
            </button>
          </div>
        ) : null}
      </div>

      {hasPairs ? (
        <ul className="min-w-0 space-y-2">
          {pairs.map((pair) => {
            const key = pairKey(pair);
            const isSelected = selected.has(key);
            const leftAccountId = pair.left.accountId;
            const rightAccountId = pair.right.accountId;
            return (
              <li
                key={key}
                className="min-w-0 rounded-lg border border-border/60 p-3"
                data-kind={pair.kind}
              >
                <div className="flex items-start gap-2">
                  <label className="captain-touch flex size-11 shrink-0 items-center justify-center">
                    <input
                      type="checkbox"
                      className={CHECKBOX_CLASS}
                      checked={isSelected}
                      onChange={() => toggle(pair)}
                      aria-label={copy.selectPairAria}
                    />
                  </label>
                  <div className="min-w-0 flex-1 space-y-2">
                    <p className="captain-type-meta text-muted-foreground">
                      {pair.kind === "cross-account"
                        ? copy.kindCrossAccount
                        : copy.kindSameAccount}
                      {pair.score < 1 ||
                      (pair.kind === "cross-account" && !pair.ownerKnown)
                        ? ` · ${copy.importTwinsCheckHint}`
                        : ""}
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <TwinCard
                        row={pair.left}
                        eyebrow={copy.keepLine}
                        tone="keep"
                        amount={flowActual(pair.left.amount, pair.left.flow)}
                        moveLabel={
                          pair.kind === "cross-account" && rightAccountId
                            ? copy.moveToAccount(
                                pair.right.accountName ?? copy.noAccount,
                              )
                            : null
                        }
                        deleteLabel={copy.deleteDrop}
                        busy={busy}
                        onMove={
                          pair.kind === "cross-account" && rightAccountId
                            ? () =>
                                setConfirm({
                                  kind: "move",
                                  ids: [pair.left.id],
                                  accountId: rightAccountId,
                                  accountName:
                                    pair.right.accountName ?? copy.noAccount,
                                })
                            : undefined
                        }
                        onDelete={() =>
                          setConfirm({ kind: "delete", ids: [pair.left.id] })
                        }
                        moveTestId="budget-import-twins-move"
                      />
                      <TwinCard
                        row={pair.right}
                        eyebrow={copy.dropLine}
                        tone="drop"
                        amount={flowActual(pair.right.amount, pair.right.flow)}
                        moveLabel={
                          pair.kind === "cross-account" && leftAccountId
                            ? copy.moveToAccount(
                                pair.left.accountName ?? copy.noAccount,
                              )
                            : null
                        }
                        deleteLabel={copy.deleteDrop}
                        busy={busy}
                        onMove={
                          pair.kind === "cross-account" && leftAccountId
                            ? () =>
                                setConfirm({
                                  kind: "move",
                                  ids: [pair.right.id],
                                  accountId: leftAccountId,
                                  accountName:
                                    pair.left.accountName ?? copy.noAccount,
                                })
                            : undefined
                        }
                        onDelete={() =>
                          setConfirm({ kind: "delete", ids: [pair.right.id] })
                        }
                        moveTestId="budget-import-twins-move"
                      />
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}

      {hasPairs ? (
        <Button
          type="button"
          variant="outline"
          className="captain-touch h-11 w-full"
          disabled={busy || selectedPairs.length === 0}
          data-testid="budget-import-twins-apply"
          onClick={() => setConfirm({ kind: "apply" })}
        >
          {copy.applySelected}
        </Button>
      ) : null}

      <CaptainConfirmDialog
        open={confirm?.kind === "move"}
        onOpenChange={(next) => {
          if (!next) setConfirm(null);
        }}
        title={copy.moveConfirmTitle}
        description={
          confirm?.kind === "move"
            ? copy.moveConfirmDescription(
                confirm.ids.length,
                confirm.accountName,
              )
            : undefined
        }
        confirmLabel={copy.moveConfirm}
        cancelLabel={formCancel}
        confirmTestId="budget-import-twins-move-confirm"
        loading={busy}
        onConfirm={() => {
          if (confirm?.kind === "move") {
            void runMove(confirm.ids, confirm.accountId);
          }
        }}
      />
      <CaptainConfirmDialog
        open={confirm?.kind === "delete"}
        onOpenChange={(next) => {
          if (!next) setConfirm(null);
        }}
        title={inbox.deleteTitle}
        description={
          confirm?.kind === "delete"
            ? copy.applyConfirmDelete(confirm.ids.length)
            : undefined
        }
        confirmLabel={inbox.deleteConfirm}
        cancelLabel={formCancel}
        variant="destructive"
        loading={busy}
        onConfirm={() => {
          if (confirm?.kind === "delete") void runDelete(confirm.ids);
        }}
      />
      <CaptainConfirmDialog
        open={confirm?.kind === "apply"}
        onOpenChange={(next) => {
          if (!next) setConfirm(null);
        }}
        title={copy.applyConfirmTitle}
        description={
          confirm?.kind === "apply"
            ? copy.applyConfirmDelete(applyPlan.deleteIds.length)
            : undefined
        }
        confirmLabel={copy.applySelected}
        cancelLabel={formCancel}
        confirmTestId="budget-import-twins-apply-confirm"
        loading={busy}
        onConfirm={() => void applySelected()}
      />
    </section>
  );
}

function TwinCard({
  row,
  eyebrow,
  tone,
  amount,
  moveLabel,
  deleteLabel,
  busy,
  onMove,
  onDelete,
  moveTestId,
}: {
  row: BudgetDuplicateListPair["left"];
  eyebrow: string;
  tone: "keep" | "drop";
  amount: string;
  moveLabel?: string | null;
  deleteLabel: string;
  busy: boolean;
  onMove?: () => void;
  onDelete: () => void;
  moveTestId?: string;
}) {
  const payee = budgetInboxPayeeDisplay(row.payee).title;
  return (
    <div
      className={cn(
        "min-w-0 rounded-lg border px-3 py-2",
        tone === "keep"
          ? "border-[var(--captain-gold)]/30 bg-muted/15"
          : "border-border/50 bg-background/50 dark:bg-[var(--surface-2)]",
      )}
    >
      <p className="captain-type-meta text-muted-foreground/70">{eyebrow}</p>
      <p className="mt-1 truncate font-medium text-foreground">{payee}</p>
      <p className="captain-type-meta text-muted-foreground">
        {row.date} · {amount}
        {row.accountName ? ` · ${row.accountName}` : ""}
      </p>
      <div className="mt-1 flex flex-wrap gap-x-3">
        {moveLabel && onMove ? (
          <button
            type="button"
            data-testid={moveTestId}
            className="captain-touch captain-focus-ring inline-flex min-h-11 items-center rounded-sm px-1 captain-type-meta font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-foreground hover:underline"
            disabled={busy}
            onClick={onMove}
          >
            {moveLabel}
          </button>
        ) : null}
        <button
          type="button"
          className="captain-touch captain-focus-ring inline-flex min-h-11 items-center rounded-sm px-1 captain-type-meta font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          disabled={busy}
          onClick={onDelete}
        >
          {deleteLabel}
        </button>
      </div>
    </div>
  );
}

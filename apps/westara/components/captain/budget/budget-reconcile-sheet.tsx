"use client";

import { Check, CheckCheck, Copy } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { BudgetDeleteLinePreview } from "@/components/captain/budget/budget-delete-line-preview";
import { BudgetImportDuplicateSection } from "@/components/captain/budget/budget-import-duplicate-section";
import {
  BudgetSheet,
  BudgetSheetFooter,
  BudgetSheetHeader,
} from "@/components/captain/budget/budget-sheet-shell";
import { BudgetTransactionMiniSheet } from "@/components/captain/budget/budget-transaction-mini-sheet";
import { CaptainAiInsightsIcon } from "@/components/captain/captain-ai-icons";
import { CaptainConfirmDialog } from "@/components/captain/captain-confirm-dialog";
import { CaptainDecisionRow } from "@/components/captain/captain-decision-row";
import { ExplainNumberLink } from "@/components/captain/explain-number-link";
import { Button } from "@/components/ui/button";
import {
  FormattedAmount,
  FormattedDate,
} from "@/components/ui/formatted-amount";
import { useAiSharedCopy } from "@/hooks/use-ai-shared-copy";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useBudgetReconcileKeepBothKeys } from "@/hooks/use-budget-reconcile-keep-both";
import { useCaptainAccountsWhenOpen } from "@/hooks/use-captain-accounts-when-open";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useIsSovereignOptional } from "@/hooks/use-no-built-in-ai-source";
import { useUndoStack } from "@/hooks/use-undo-stack";
import { accountSpendIdentityLine } from "@/lib/captain/accounts/accounts-picker-client-shared";
import { requestCaptainAiInsights } from "@/lib/captain/ai/ai-insights-shared";
import { BANK_CSV_MAX_IMPORT_ROWS } from "@/lib/captain/ai/bank-csv-types-shared";
import type { BankImportProductKind } from "@/lib/captain/budget/bank-import-card-signal-shared";
import { bankImportAccountProductKind } from "@/lib/captain/budget/budget-import-label-shared";
import { resolveBudgetImportSourceKind } from "@/lib/captain/budget/budget-import-source-display-shared";
import { budgetInboxPayeeDisplay } from "@/lib/captain/budget/budget-inbox-payee-display-shared";
import {
  type BudgetSpendMonth,
  budgetSpendHref,
  defaultMonthForSpendCreate,
} from "@/lib/captain/budget/budget-period-shared";
import {
  addBudgetReconcileKeepBothKey,
  budgetReconcileKeepBothKey,
  filterBudgetReconcileKeepBothPairs,
} from "@/lib/captain/budget/budget-reconcile-keep-both-shared";
import {
  type BudgetReconcilePair,
  buildBudgetReconcilePairs,
  collectBudgetReconcilePairIds,
  collectBudgetReconcilePairLineIds,
  countUnclearedImported,
  orientedBudgetReconcilePair,
  pairBudgetReconcileKey,
  shouldFlipPairToKeepAccount,
  uniqueReconcilePairAccountIds,
} from "@/lib/captain/budget/budget-reconcile-shared";
import { resolveBudgetReconcileStatus } from "@/lib/captain/budget/budget-reconcile-status-shared";
import {
  acceptBudgetReconcilePairsClient,
  bulkDeleteBudgetTransactionsInChunks,
  deleteBudgetTransactionClient,
  restoreBudgetReconcilePairsClient,
} from "@/lib/captain/budget/budget-transactions-client-shared";
import {
  type BudgetTransactionRow,
  periodFromBudgetTransactionDate,
} from "@/lib/captain/budget/budget-transactions-shared";
import { formatDate } from "@/lib/captain/core/formatters";
import { captainCelebrateSave } from "@/lib/captain/core/success-feedback-shared";
import type { FleetAccount } from "@/lib/captain/fleet/fleet-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { HOUSEHOLD_PERSON_QUERY } from "@/lib/household/ledger-scope-shared";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

const CHECKBOX_CLASS =
  "size-5 shrink-0 rounded border-border accent-[var(--captain-gold)]";

/** Sheet dismiss — quiet outline, same night wash as the Actuals Booking control. */
const DISMISS_BUTTON_CLASS =
  "captain-quiet-outline captain-touch h-11 min-h-11 w-full font-medium sm:h-10 sm:min-h-10";

function pairKey(pair: BudgetReconcilePair): string {
  return pairBudgetReconcileKey(pair);
}

type BudgetReconcileSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  rows: BudgetTransactionRow[];
  year: number;
  /** Viewed Actuals period — preserved after accept (supports year-All). */
  month: BudgetSpendMonth;
  onReconciled?: (rows?: BudgetTransactionRow[]) => void;
};

function importSourceLabel(
  row: BudgetReconcilePair["imported"],
  copy: ReturnType<typeof useBudgetCopy>["reconcileSheet"],
): string {
  if (!row.importHash?.trim()) return copy.youLogged;
  const kind = resolveBudgetImportSourceKind(row.importHash);
  if (kind === "bank") return copy.fromOpenBanking;
  if (kind === "csv") return copy.fromCsvFile;
  return copy.fromBankCsv;
}

function reconcileAccountLine(
  row: Pick<BudgetTransactionRow, "accountId">,
  accountsById: ReadonlyMap<string, FleetAccount> | null,
  noAccount: string,
): string | null {
  const accountId = row.accountId?.trim();
  if (!accountId) return noAccount;
  if (accountsById == null) return null;
  const account = accountsById.get(accountId);
  if (!account) return noAccount;
  return accountSpendIdentityLine(account) || noAccount;
}

function PairSide({
  eyebrow,
  row,
  accountLine,
  tone,
  editAria,
  keepThisLabel,
  keepThisAria,
  onKeep,
  onEdit,
}: {
  eyebrow: string;
  row: BudgetReconcilePair["imported"];
  accountLine: string | null;
  tone: "keep" | "drop";
  editAria: string;
  keepThisLabel: string;
  keepThisAria: string;
  onKeep: () => void;
  onEdit: (row: BudgetTransactionRow) => void;
}) {
  const { flowActual } = useFormatBaseMoney();
  const formatLocale = useFormatLocale();
  const isKeep = tone === "keep";
  const isIncome = row.flow === "income";
  const display = budgetInboxPayeeDisplay(row.payee);
  return (
    <div
      className={cn(
        "min-w-0 max-w-full rounded-lg border px-3 py-2",
        isKeep
          ? "border-[var(--captain-gold)]/30 bg-muted/15"
          : "border-border/50 bg-background/50 dark:bg-[var(--surface-2)]",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 truncate captain-type-meta text-muted-foreground/70">
          {eyebrow}
        </p>
        {isKeep ? null : (
          <button
            type="button"
            className="captain-touch captain-focus-ring -mr-1 inline-flex min-h-11 shrink-0 items-center rounded-sm px-2 captain-type-meta font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-foreground hover:underline"
            aria-label={keepThisAria}
            onClick={onKeep}
          >
            {keepThisLabel}
          </button>
        )}
      </div>
      <button
        type="button"
        className={cn(
          "mt-1 block w-full min-w-0 max-w-full rounded-sm text-left captain-focus-ring",
          "transition-colors duration-captain-whisper ease-captain-calm",
          "active:scale-[0.98] motion-reduce:active:scale-100",
        )}
        aria-label={editAria}
        onClick={() => onEdit(row)}
      >
        <p
          className="max-w-full truncate text-base font-medium sm:text-sm"
          title={row.payee?.trim() || undefined}
        >
          {display.title || row.payee || "—"}
        </p>
        {display.memo ? (
          <p
            className="mt-0.5 max-w-full truncate captain-type-meta text-muted-foreground/80"
            title={display.memo}
          >
            {display.memo}
          </p>
        ) : null}
        <p
          className={cn(
            "mt-1.5 font-mono text-base font-semibold tabular-nums tracking-tight",
            isIncome
              ? "text-[var(--captain-gold)]"
              : "text-[var(--captain-crimson)]",
          )}
        >
          <FormattedAmount text={flowActual(row.amount, row.flow)} />
        </p>
        <p className="mt-0.5 font-mono text-base tabular-nums text-muted-foreground sm:text-sm">
          <time dateTime={row.date}>
            <FormattedDate text={formatDate(row.date, formatLocale)} />
          </time>
        </p>
        {accountLine ? (
          <p className="mt-0.5 max-w-full truncate captain-type-meta text-muted-foreground">
            {accountLine}
          </p>
        ) : null}
      </button>
    </div>
  );
}

function PairRow({
  pair,
  accountsById,
  selected,
  flipped,
  onToggle,
  onKeepSide,
  onKeepBoth,
  onEdit,
}: {
  pair: BudgetReconcilePair;
  accountsById: ReadonlyMap<string, FleetAccount> | null;
  selected: boolean;
  flipped: boolean;
  onToggle: (key: string) => void;
  onKeepSide: (key: string, side: "suggested" | "other") => void;
  onKeepBoth: (pair: BudgetReconcilePair) => void;
  onEdit: (row: BudgetTransactionRow) => void;
}) {
  const budgetCopy = useBudgetCopy();
  const reconcile = budgetCopy.reconcileSheet;
  const importTwin = pair.kind === "import-import";
  const { keep, drop } = orientedBudgetReconcilePair(pair, flipped);
  const keepSource = importSourceLabel(keep, reconcile);
  const dropSource = importSourceLabel(drop, reconcile);
  const keepLabel = `${keepSource} · ${reconcile.keepLine}`;
  const dropLabel = `${dropSource} · ${reconcile.dropLine}`;
  const key = pairKey(pair);

  return (
    <li
      className={cn(
        "min-w-0 max-w-full overflow-hidden rounded-xl border bg-card/30 p-3",
        selected ? "border-[var(--captain-gold)]/25" : "border-border/50",
      )}
    >
      <div className="flex items-start gap-1">
        <label className="captain-touch flex size-11 shrink-0 items-center justify-center">
          <input
            type="checkbox"
            className={CHECKBOX_CLASS}
            checked={selected}
            onChange={() => onToggle(key)}
            aria-label={reconcile.selectPairAria}
          />
        </label>
        <p className="flex min-w-0 flex-1 items-center gap-1.5 pt-2.5 captain-type-meta text-muted-foreground/80">
          <Copy className="size-3 text-[var(--captain-gold)]/80" aria-hidden />
          {importTwin
            ? reconcile.likelyImportTwin(Math.round(pair.score * 100))
            : reconcile.likelyMatch(Math.round(pair.score * 100))}
        </p>
      </div>
      <div className="mt-2 grid min-w-0 grid-cols-1 gap-2 md:grid-cols-2">
        <PairSide
          eyebrow={keepLabel}
          row={keep}
          accountLine={reconcileAccountLine(
            keep,
            accountsById,
            reconcile.noAccount,
          )}
          tone="keep"
          editAria={budgetCopy.inbox.editRowAria(
            budgetInboxPayeeDisplay(keep.payee).title ||
              keep.payee.trim() ||
              "—",
          )}
          keepThisLabel={reconcile.keepThis}
          keepThisAria={reconcile.keepThisAria(
            budgetInboxPayeeDisplay(keep.payee).title ||
              keep.payee.trim() ||
              "—",
          )}
          onKeep={() => onKeepSide(key, "suggested")}
          onEdit={onEdit}
        />
        <PairSide
          eyebrow={dropLabel}
          row={drop}
          accountLine={reconcileAccountLine(
            drop,
            accountsById,
            reconcile.noAccount,
          )}
          tone="drop"
          editAria={budgetCopy.inbox.editRowAria(
            budgetInboxPayeeDisplay(drop.payee).title ||
              drop.payee.trim() ||
              "—",
          )}
          keepThisLabel={reconcile.keepThis}
          keepThisAria={reconcile.keepThisAria(
            budgetInboxPayeeDisplay(drop.payee).title ||
              drop.payee.trim() ||
              "—",
          )}
          onKeep={() => onKeepSide(key, "other")}
          onEdit={onEdit}
        />
      </div>
      <div className="mt-2 pl-11">
        <button
          type="button"
          className="captain-touch captain-focus-ring inline-flex min-h-11 items-center rounded-sm px-1 captain-type-meta font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          aria-label={reconcile.keepBothAria}
          data-testid="budget-reconcile-keep-both"
          onClick={() => onKeepBoth(pair)}
        >
          {reconcile.keepBoth}
        </button>
      </div>
    </li>
  );
}

function ReconcileEmpty({
  uncleared,
  title,
  body,
  askLabel,
  onAsk,
}: {
  uncleared: boolean;
  title: string;
  body: string;
  askLabel: string;
  onAsk?: () => void;
}) {
  const Icon = uncleared ? Copy : Check;
  return (
    <div
      className="flex flex-col items-center px-2 py-8 text-center sm:py-10"
      data-testid="budget-reconcile-empty"
    >
      <div
        className="mb-4 flex size-12 items-center justify-center rounded-2xl border border-border/50 bg-muted/20 text-muted-foreground"
        aria-hidden
      >
        <Icon className="size-5" strokeWidth={1.5} />
      </div>
      {uncleared ? (
        <p className="text-base font-semibold tracking-tight text-foreground text-pretty">
          {title}
        </p>
      ) : null}
      <p
        className={cn(
          "mx-auto max-w-sm text-pretty",
          uncleared
            ? "mt-1.5 captain-type-meta text-muted-foreground"
            : "text-base font-semibold tracking-tight text-foreground",
        )}
      >
        {body}
      </p>
      {onAsk ? (
        <Button
          type="button"
          variant="outline"
          className="captain-quiet-outline captain-touch mt-5 h-11 min-h-11 w-full max-w-xs gap-2 sm:h-10 sm:min-h-10"
          onClick={onAsk}
        >
          <CaptainAiInsightsIcon className="size-4" />
          {askLabel}
        </Button>
      ) : null}
    </div>
  );
}

export function BudgetReconcileSheet({
  open,
  onOpenChange,
  rows,
  year,
  month,
  onReconciled,
}: BudgetReconcileSheetProps) {
  const sovereign = useIsSovereignOptional();
  const aiShared = useAiSharedCopy();
  const budgetCopy = useBudgetCopy();
  const reconcile = budgetCopy.reconcileSheet;
  const { flowActual } = useFormatBaseMoney();
  const { toastCaptainError } = useCaptainErrorToast();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { push } = useUndoStack();
  const [accepting, setAccepting] = useState(false);
  const [wiping, setWiping] = useState(false);
  const [editRow, setEditRow] = useState<BudgetTransactionRow | null>(null);
  const [confirmDelete, setConfirmDelete] =
    useState<BudgetTransactionRow | null>(null);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const confirmWipeRef = useRef(false);
  const [twinsBusy, setTwinsBusy] = useState(false);
  const [twinsDialog, setTwinsDialog] = useState(false);
  const [twinsSummary, setTwinsSummary] = useState({
    count: 0,
    loading: false,
  });
  const [unselectedKeys, setUnselectedKeys] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [flippedKeys, setFlippedKeys] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const keepBothKeys = useBudgetReconcileKeepBothKeys();
  const { accountsById } = useCaptainAccountsWhenOpen(open);
  const reconcileMatchContext = useMemo(() => {
    if (!accountsById) return undefined;
    const accountIbanLast4ById = new Map<string, string | null>();
    const accountProductKindById = new Map<
      string,
      BankImportProductKind | null
    >();
    for (const [id, account] of accountsById) {
      accountIbanLast4ById.set(id, account.ibanLast4 ?? null);
      accountProductKindById.set(id, bankImportAccountProductKind(account));
    }
    return { accountIbanLast4ById, accountProductKindById };
  }, [accountsById]);

  const pairs = useMemo(
    () =>
      filterBudgetReconcileKeepBothPairs(
        buildBudgetReconcilePairs(rows, reconcileMatchContext),
        keepBothKeys,
      ),
    [keepBothKeys, reconcileMatchContext, rows],
  );
  const selectedPairs = useMemo(
    () => pairs.filter((pair) => !unselectedKeys.has(pairKey(pair))),
    [pairs, unselectedKeys],
  );
  const selectedCount = selectedPairs.length;
  const selectedLineIds = useMemo(
    () => collectBudgetReconcilePairLineIds(selectedPairs),
    [selectedPairs],
  );
  const allSelected = pairs.length > 0 && selectedCount === pairs.length;
  const keepAccountOptions = useMemo(() => {
    const ids = uniqueReconcilePairAccountIds(pairs);
    if (ids.length < 2) return [];
    return ids.map((id) => {
      const account = accountsById?.get(id);
      return {
        id,
        label: account ? accountSpendIdentityLine(account) : id.slice(0, 8),
      };
    });
  }, [accountsById, pairs]);
  const unclearedImported = useMemo(() => countUnclearedImported(rows), [rows]);
  const reconcileStatus = useMemo(
    () =>
      resolveBudgetReconcileStatus(rows, keepBothKeys, reconcileMatchContext),
    [keepBothKeys, reconcileMatchContext, rows],
  );
  const insightsMonth = defaultMonthForSpendCreate({ year, month });
  const spendReturnHref = budgetSpendHref(
    year,
    month,
    null,
    null,
    searchParams.get(HOUSEHOLD_PERSON_QUERY),
    searchParams.get("accountId"),
  );
  const editPeriod = editRow
    ? (periodFromBudgetTransactionDate(editRow.date) ?? {
        year,
        month: insightsMonth,
      })
    : { year, month: insightsMonth };

  function setWipeConfirm(next: boolean) {
    confirmWipeRef.current = next;
    setConfirmWipe(next);
  }

  function handleSheetOpenChange(next: boolean) {
    if (!next && confirmWipeRef.current) {
      setWipeConfirm(false);
      return;
    }
    if (!next) {
      setEditRow(null);
      setConfirmDelete(null);
      setWipeConfirm(false);
      setUnselectedKeys(new Set());
      setFlippedKeys(new Set());
    }
    onOpenChange(next);
  }

  function togglePair(key: string) {
    setUnselectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function toggleAllPairs() {
    setUnselectedKeys(allSelected ? new Set(pairs.map(pairKey)) : new Set());
  }

  function keepBoth(pair: BudgetReconcilePair) {
    const key = budgetReconcileKeepBothKey(pair.importedId, pair.manualId);
    if (!key) return;
    addBudgetReconcileKeepBothKey(key);
    toast.success(reconcile.toastKeepBoth);
    const remaining = pairs.filter((item) => item !== pair);
    if (remaining.length === 0) {
      handleSheetOpenChange(false);
    }
  }

  function keepSide(key: string, side: "suggested" | "other") {
    setFlippedKeys((prev) => {
      const next = new Set(prev);
      if (side === "other") next.add(key);
      else next.delete(key);
      return next;
    });
  }

  function keepAllFromAccount(accountId: string) {
    setFlippedKeys((prev) => {
      const next = new Set(prev);
      for (const pair of pairs) {
        const key = pairKey(pair);
        if (shouldFlipPairToKeepAccount(pair, accountId)) next.add(key);
        else if (pair.imported.accountId?.trim() === accountId) {
          next.delete(key);
        }
      }
      return next;
    });
  }

  async function deleteConfirmed() {
    if (!confirmDelete) return;
    try {
      await deleteBudgetTransactionClient(confirmDelete.id);
      setConfirmDelete(null);
      onReconciled?.();
      router.refresh();
    } catch (err) {
      toastCaptainError(budgetCopy.inbox.toastCouldNotRemove, err);
    }
  }

  async function wipeSelected() {
    if (selectedLineIds.length === 0) return;
    const closeAfter = selectedCount === pairs.length;
    await withBusy(setWiping, async () => {
      try {
        await bulkDeleteBudgetTransactionsInChunks(
          selectedLineIds,
          BANK_CSV_MAX_IMPORT_ROWS,
        );
        toast.success(reconcile.toastWiped(selectedCount));
        setWipeConfirm(false);
        setUnselectedKeys(new Set());
        setFlippedKeys(new Set());
        onReconciled?.();
        if (closeAfter) {
          handleSheetOpenChange(false);
          router.replace(spendReturnHref);
        }
        router.refresh();
      } catch (err) {
        toastCaptainError(reconcile.toastWipeFailed, err);
      }
    });
  }

  const sheetDescription = useMemo(() => {
    if (pairs.length > 0) {
      return reconcile.pairsDescription(pairs.length);
    }
    if (unclearedImported > 0) {
      return reconcile.unclearedDescription(unclearedImported);
    }
    return reconcile.emptyWaiting;
  }, [pairs.length, reconcile, unclearedImported]);

  async function acceptSelected() {
    if (selectedPairs.length === 0) return;
    const snapshot = rows;
    const acceptedPairs = selectedPairs;
    const closeAfter = acceptedPairs.length === pairs.length;
    await withBusy(setAccepting, async () => {
      try {
        const payload = acceptedPairs.map((pair) => {
          const oriented = orientedBudgetReconcilePair(
            pair,
            flippedKeys.has(pairKey(pair)),
          );
          return {
            keepId: oriented.keepId,
            dropId: oriented.dropId,
          };
        });
        const outcome = await acceptBudgetReconcilePairsClient(payload);
        const pairIds = {
          current: collectBudgetReconcilePairIds(outcome.rows),
        };
        if (pairIds.current.length > 0) {
          push({
            id: crypto.randomUUID(),
            label: reconcile.toastMatched(outcome.accepted),
            payload: pairIds,
            undo: async () => {
              try {
                await restoreBudgetReconcilePairsClient(pairIds.current);
              } catch (err) {
                toastCaptainError(reconcile.undoFailed, err);
                throw new Error("RECONCILE_UNDO_FAILED");
              }
              onReconciled?.(snapshot);
              router.refresh();
            },
            redo: async () => {
              const redone = await acceptBudgetReconcilePairsClient(payload);
              pairIds.current = collectBudgetReconcilePairIds(redone.rows);
              onReconciled?.(redone.rows);
              router.refresh();
            },
          });
        }
        setUnselectedKeys(new Set());
        setFlippedKeys(new Set());
        onReconciled?.(outcome.rows);
        if (closeAfter) {
          handleSheetOpenChange(false);
          // Keep year-All (`month=all`) or the viewed month — do not force a synthetic month.
          router.replace(spendReturnHref);
        }
        captainCelebrateSave();
        // Undo strip owns confirmation (push above); avoid stacked success toast.
        router.refresh();
      } catch (err) {
        toastCaptainError(reconcile.toastFailed, err);
      }
    });
  }

  return (
    <>
      <BudgetSheet
        open={open}
        onOpenChange={handleSheetOpenChange}
        side="bottom"
        dismiss="drag"
        fit={
          pairs.length === 0 &&
          twinsSummary.count === 0 &&
          !twinsSummary.loading
        }
        disablePointerDismissal={
          editRow != null || confirmDelete != null || confirmWipe || twinsDialog
        }
      >
        <BudgetSheetHeader
          title={reconcile.title}
          subtitle={sheetDescription}
          className="text-left"
        />
        {reconcileStatus.state === "needs_review" ? (
          <div className="shrink-0 px-5 pt-2">
            <ExplainNumberLink
              context={{
                topic: "reconcile-status",
                status: reconcileStatus,
              }}
            />
          </div>
        ) : null}

        <div className="min-h-0 w-full min-w-0 flex-1 space-y-4 overflow-x-hidden overflow-y-auto overscroll-contain px-5 py-4">
          <BudgetImportDuplicateSection
            open={open}
            year={year}
            month={month}
            accountId={searchParams.get("accountId")}
            onChanged={() => onReconciled?.()}
            onBusyChange={setTwinsBusy}
            onDialogOpenChange={setTwinsDialog}
            onSummaryChange={setTwinsSummary}
          />
          {pairs.length > 0 ? (
            <div className="space-y-3">
              <label className="flex items-center gap-2">
                <span className="captain-touch flex size-11 shrink-0 items-center justify-center">
                  <input
                    type="checkbox"
                    className={CHECKBOX_CLASS}
                    checked={allSelected}
                    onChange={toggleAllPairs}
                    aria-label={reconcile.selectAll}
                  />
                </span>
                <span className="captain-type-meta text-muted-foreground">
                  {reconcile.selectAll}
                  {selectedCount > 0 && selectedCount < pairs.length
                    ? ` · ${reconcile.selectedCount(selectedCount)}`
                    : null}
                </span>
              </label>
              <p className="captain-type-meta text-muted-foreground/80">
                {reconcile.wipeHint}
              </p>
              {keepAccountOptions.length > 1 ? (
                <div className="flex flex-wrap gap-x-3 gap-y-1 pl-1">
                  {keepAccountOptions.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      className="captain-touch captain-focus-ring inline-flex min-h-11 items-center rounded-sm px-1 captain-type-meta font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-foreground hover:underline"
                      onClick={() => keepAllFromAccount(option.id)}
                    >
                      {reconcile.keepAllFrom(option.label)}
                    </button>
                  ))}
                </div>
              ) : null}
              <ul className="min-w-0 space-y-2">
                {pairs.map((pair) => (
                  <PairRow
                    key={pairKey(pair)}
                    pair={pair}
                    accountsById={accountsById}
                    selected={!unselectedKeys.has(pairKey(pair))}
                    flipped={flippedKeys.has(pairKey(pair))}
                    onToggle={togglePair}
                    onKeepSide={keepSide}
                    onKeepBoth={keepBoth}
                    onEdit={setEditRow}
                  />
                ))}
              </ul>
            </div>
          ) : twinsSummary.loading || twinsSummary.count > 0 ? null : (
            <ReconcileEmpty
              uncleared={unclearedImported > 0}
              title={reconcile.emptyTitle}
              body={
                unclearedImported > 0
                  ? reconcile.emptyUncleared
                  : reconcile.emptyClear
              }
              askLabel={aiShared.askGrokHelp}
              onAsk={
                sovereign
                  ? undefined
                  : () =>
                      requestCaptainAiInsights({
                        scope: "budget",
                        year,
                        month: insightsMonth,
                      })
              }
            />
          )}
        </div>

        <BudgetSheetFooter>
          {pairs.length > 0 ? (
            <Button
              type="button"
              variant="destructive"
              className="captain-touch h-11 w-full"
              disabled={accepting || wiping || twinsBusy || selectedCount === 0}
              data-testid="budget-reconcile-wipe"
              onClick={() => setWipeConfirm(true)}
            >
              {reconcile.deleteSelected}
            </Button>
          ) : null}
          {pairs.length > 0 ? (
            <CaptainDecisionRow>
              <Button
                type="button"
                variant="outline"
                className={DISMISS_BUTTON_CLASS}
                onClick={() => handleSheetOpenChange(false)}
              >
                {reconcile.reviewInbox}
              </Button>
              <Button
                variant="gold"
                type="button"
                className="captain-touch h-11 w-full gap-2 captain-bg-gold captain-bg-gold-hover captain-text-on-gold sm:h-10"
                disabled={
                  accepting || wiping || twinsBusy || selectedCount === 0
                }
                onClick={() => void acceptSelected()}
              >
                <CheckCheck className="size-4" aria-hidden />
                {allSelected
                  ? reconcile.acceptAll
                  : reconcile.acceptSelected(selectedCount)}
              </Button>
            </CaptainDecisionRow>
          ) : (
            <Button
              type="button"
              variant="outline"
              className={DISMISS_BUTTON_CLASS}
              onClick={() => handleSheetOpenChange(false)}
            >
              {reconcile.reviewInbox}
            </Button>
          )}
        </BudgetSheetFooter>
      </BudgetSheet>
      <BudgetTransactionMiniSheet
        open={editRow != null}
        mode="edit"
        year={editPeriod.year}
        month={editPeriod.month}
        transaction={editRow}
        onOpenChange={(next) => {
          if (!next) setEditRow(null);
        }}
        onSaved={() => {
          onReconciled?.();
        }}
        onDelete={(row) => {
          setEditRow(null);
          setConfirmDelete(row);
        }}
      />
      <CaptainConfirmDialog
        open={confirmDelete != null}
        onOpenChange={(next) => {
          if (!next) setConfirmDelete(null);
        }}
        title={budgetCopy.inbox.deleteTitle}
        size="lg"
        description={
          confirmDelete ? (
            <BudgetDeleteLinePreview
              payee={confirmDelete.payee}
              fallbackName="—"
              amount={flowActual(confirmDelete.amount, confirmDelete.flow)}
            />
          ) : undefined
        }
        confirmLabel={budgetCopy.inbox.deleteConfirm}
        cancelLabel={budgetCopy.form.cancel}
        variant="destructive"
        onConfirm={() => void deleteConfirmed()}
      />
      <CaptainConfirmDialog
        open={confirmWipe}
        onOpenChange={setWipeConfirm}
        title={reconcile.wipeConfirmTitle}
        description={reconcile.wipeConfirmDescription(
          selectedCount,
          selectedLineIds.length,
        )}
        confirmLabel={reconcile.wipeConfirm(selectedCount)}
        cancelLabel={budgetCopy.form.cancel}
        variant="destructive"
        loading={wiping}
        confirmDisabled={selectedCount === 0}
        confirmTestId="budget-reconcile-wipe-confirm"
        onConfirm={() => void wipeSelected()}
      />
    </>
  );
}

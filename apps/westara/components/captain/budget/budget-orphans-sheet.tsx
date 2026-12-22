"use client";

import { Check, CircleAlert, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useMemo, useRef, useState } from "react";

import {
  BudgetSheet,
  BudgetSheetFooter,
  BudgetSheetHeader,
} from "@/components/captain/budget/budget-sheet-shell";
import { CaptainConfirmDialog } from "@/components/captain/captain-confirm-dialog";
import { CaptainDecisionRow } from "@/components/captain/captain-decision-row";
import { Button } from "@/components/ui/button";
import {
  FormattedAmount,
  FormattedDate,
} from "@/components/ui/formatted-amount";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useCaptainAccountsWhenOpen } from "@/hooks/use-captain-accounts-when-open";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { accountOptionLabel } from "@/lib/captain/accounts/accounts-picker-client-shared";
import { BANK_CSV_MAX_IMPORT_ROWS } from "@/lib/captain/ai/bank-csv-types-shared";
import {
  accountsForActualsPicker,
  defaultAccountIdFromOptions,
} from "@/lib/captain/budget/budget-import-label-shared";
import { budgetInboxPayeeDisplay } from "@/lib/captain/budget/budget-inbox-payee-display-shared";
import { listOrphanBudgetTransactions } from "@/lib/captain/budget/budget-reconcile-shared";
import {
  bulkAssignBudgetTransactionsInChunks,
  bulkDeleteBudgetTransactionsInChunks,
} from "@/lib/captain/budget/budget-transactions-client-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";

import { formatDate } from "@/lib/captain/core/formatters";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

const CHECKBOX_CLASS =
  "size-5 shrink-0 rounded border-border accent-[var(--captain-gold)]";

/** Sheet dismiss — quiet outline, same night wash as Review duplicates. */
const DISMISS_BUTTON_CLASS =
  "captain-quiet-outline captain-touch h-11 min-h-11 w-full font-medium sm:h-10 sm:min-h-10";

const QUIET_BUTTON_CLASS =
  "captain-quiet-outline captain-touch h-11 min-h-11 w-full sm:h-10 sm:min-h-10";

type BudgetOrphansSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  rows: BudgetTransactionRow[];
  onDeleted?: () => void;
  onAssigned?: () => void;
};

function OrphanRow({
  row,
  selected,
  selectAria,
  onToggle,
}: {
  row: BudgetTransactionRow;
  selected: boolean;
  selectAria: string;
  onToggle: (id: string) => void;
}) {
  const { flowActual } = useFormatBaseMoney();
  const formatLocale = useFormatLocale();
  const name =
    budgetInboxPayeeDisplay(row.payee).title || row.payee.trim() || "—";
  const isIncome = row.flow === "income";
  return (
    <li>
      <label
        className={cn(
          "flex cursor-pointer items-start gap-2 py-2.5",
          selected &&
            "rounded-lg bg-[color-mix(in_srgb,var(--captain-gold)_5%,transparent)]",
        )}
      >
        <span className="captain-touch flex size-11 shrink-0 items-center justify-center">
          <input
            type="checkbox"
            className={CHECKBOX_CLASS}
            checked={selected}
            onChange={() => onToggle(row.id)}
            aria-label={selectAria}
          />
        </span>
        <span className="min-w-0 flex-1 pt-2.5">
          <span
            className="block truncate text-base font-medium sm:text-sm"
            title={row.payee.trim() || undefined}
          >
            {name}
          </span>
          <span className="mt-0.5 block font-mono text-base tabular-nums text-muted-foreground sm:text-sm">
            <time dateTime={row.date}>
              <FormattedDate text={formatDate(row.date, formatLocale)} />
            </time>
          </span>
        </span>
        <span
          className={cn(
            "shrink-0 pt-2.5 font-mono text-base font-semibold tabular-nums tracking-tight",
            isIncome
              ? "text-[var(--captain-gold)]"
              : "text-[var(--captain-crimson)]",
          )}
        >
          <FormattedAmount text={flowActual(row.amount, row.flow)} />
        </span>
      </label>
    </li>
  );
}

function OrphansStatus({
  tone,
  title,
  action,
}: {
  tone: "clear" | "wait" | "failed";
  title: string;
  action?: ReactNode;
}) {
  return (
    <div
      className="flex flex-col items-center px-2 py-8 text-center sm:py-10"
      data-testid="budget-orphans-status"
    >
      <div
        className="mb-4 flex size-12 items-center justify-center rounded-2xl border border-border/50 bg-muted/20 text-muted-foreground"
        aria-hidden
      >
        {tone === "wait" ? (
          <Loader2
            className="size-5 animate-spin motion-reduce:animate-none"
            strokeWidth={1.5}
          />
        ) : tone === "failed" ? (
          <CircleAlert className="size-5" strokeWidth={1.5} />
        ) : (
          <Check className="size-5" strokeWidth={1.5} />
        )}
      </div>
      <p className="mx-auto max-w-sm text-base font-semibold tracking-tight text-foreground text-pretty">
        {title}
      </p>
      {action ? <div className="mt-5 w-full max-w-xs">{action}</div> : null}
    </div>
  );
}

export function BudgetOrphansSheet({
  open,
  onOpenChange,
  rows,
  onDeleted,
  onAssigned,
}: BudgetOrphansSheetProps) {
  const copy = useBudgetCopy();
  const orphansCopy = copy.orphansSheet;

  const router = useRouter();
  const accounts = useCaptainAccountsWhenOpen(open);
  const [selected, setSelected] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [accountId, setAccountId] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const confirmOpenRef = useRef(false);
  const [deleting, setDeleting] = useState(false);
  const [assigning, setAssigning] = useState(false);

  function setConfirm(next: boolean) {
    confirmOpenRef.current = next;
    setConfirmOpen(next);
  }

  const cashAccounts = useMemo(
    () => accountsForActualsPicker(accounts.settingsRows ?? []),
    [accounts.settingsRows],
  );
  const selectedAccountId = useMemo(() => {
    if (accountId && cashAccounts.some((account) => account.id === accountId)) {
      return accountId;
    }
    return defaultAccountIdFromOptions(cashAccounts) ?? "";
  }, [accountId, cashAccounts]);

  const orphans = useMemo(
    () => listOrphanBudgetTransactions(rows, accounts.liveAccountIds),
    [accounts.liveAccountIds, rows],
  );
  const orphanIds = useMemo(
    () => new Set(orphans.map((row) => row.id)),
    [orphans],
  );
  const selectedCount = useMemo(() => {
    let count = 0;
    for (const id of selected) {
      if (orphanIds.has(id)) count += 1;
    }
    return count;
  }, [orphanIds, selected]);
  const allSelected = orphans.length > 0 && selectedCount === orphans.length;

  function handleOpenChange(next: boolean) {
    if (!next && confirmOpenRef.current) {
      setConfirm(false);
      return;
    }
    if (!next) {
      setConfirm(false);
      setSelected(new Set());
      setAccountId("");
      accounts.reset();
    }
    onOpenChange(next);
  }

  function toggleRow(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelected(
      allSelected ? new Set() : new Set(orphans.map((row) => row.id)),
    );
  }

  async function assignSelected() {
    const ids = orphans.map((row) => row.id).filter((id) => selected.has(id));
    const targetId = selectedAccountId.trim();
    if (ids.length === 0 || !targetId) return;
    await withBusy(setAssigning, async () => {
      try {
        const assigned = await bulkAssignBudgetTransactionsInChunks(
          ids,
          targetId,
          BANK_CSV_MAX_IMPORT_ROWS,
        );
        if (assigned <= 0) {
          toast.error(orphansCopy.toastAssignFailed);
          return;
        }
        setSelected(new Set());
        onAssigned?.();
        toast.success(orphansCopy.toastAssigned(assigned));
        if (assigned >= orphans.length) handleOpenChange(false);
        router.refresh();
      } catch {
        toast.error(orphansCopy.toastAssignFailed);
      }
    });
  }

  async function deleteSelected() {
    const ids = orphans.map((row) => row.id).filter((id) => selected.has(id));
    if (ids.length === 0) return;
    await withBusy(setDeleting, async () => {
      try {
        const deleted = await bulkDeleteBudgetTransactionsInChunks(
          ids,
          BANK_CSV_MAX_IMPORT_ROWS,
        );
        setConfirm(false);
        setSelected(new Set());
        onDeleted?.();
        toast.success(orphansCopy.toastDeleted(deleted));
        if (deleted >= orphans.length) handleOpenChange(false);
        router.refresh();
      } catch {
        toast.error(orphansCopy.toastFailed);
      }
    });
  }

  const sheetTitle =
    orphans.length > 0
      ? orphansCopy.titleCount(orphans.length)
      : orphansCopy.title;
  const accountsFailed = accounts.status === "failed";
  const waitingForAccounts =
    (accounts.status === "idle" || accounts.status === "loading") &&
    orphans.length === 0;
  const busy = assigning || deleting;

  return (
    <BudgetSheet
      open={open}
      onOpenChange={handleOpenChange}
      side="bottom"
      dismiss="drag"
      fit={orphans.length === 0}
      disablePointerDismissal={confirmOpen}
    >
      <BudgetSheetHeader
        title={sheetTitle}
        subtitle={orphansCopy.description}
        className="text-left"
      />

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-5 py-4">
        {waitingForAccounts ? (
          <OrphansStatus tone="wait" title={orphansCopy.loading} />
        ) : accountsFailed && orphans.length === 0 ? (
          <OrphansStatus
            tone="failed"
            title={orphansCopy.loadFailed}
            action={
              <Button
                type="button"
                variant="outline"
                className={QUIET_BUTTON_CLASS}
                data-testid="budget-orphans-retry"
                onClick={accounts.retry}
              >
                {orphansCopy.retry}
              </Button>
            }
          />
        ) : orphans.length === 0 ? (
          <OrphansStatus tone="clear" title={orphansCopy.empty} />
        ) : (
          <>
            {accountsFailed ? (
              <div className="space-y-3">
                <p className="captain-type-meta text-muted-foreground text-pretty">
                  {orphansCopy.loadFailed}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  className={QUIET_BUTTON_CLASS}
                  data-testid="budget-orphans-retry"
                  onClick={accounts.retry}
                >
                  {orphansCopy.retry}
                </Button>
              </div>
            ) : null}
            <label className="flex items-center gap-2">
              <span className="captain-touch flex size-11 shrink-0 items-center justify-center">
                <input
                  type="checkbox"
                  className={CHECKBOX_CLASS}
                  checked={allSelected}
                  onChange={toggleAll}
                  aria-label={orphansCopy.selectAll}
                />
              </span>
              <span className="captain-type-meta text-muted-foreground">
                {orphansCopy.selectAll}
                {selectedCount > 0
                  ? ` · ${orphansCopy.selectedCount(selectedCount)}`
                  : null}
              </span>
            </label>
            <ul
              className="divide-y divide-border/25"
              data-testid="budget-orphans-list"
            >
              {orphans.map((row) => (
                <OrphanRow
                  key={row.id}
                  row={row}
                  selected={selected.has(row.id)}
                  selectAria={orphansCopy.selectRowAria(
                    budgetInboxPayeeDisplay(row.payee).title ||
                      row.payee.trim() ||
                      "—",
                  )}
                  onToggle={toggleRow}
                />
              ))}
            </ul>
          </>
        )}
      </div>

      <BudgetSheetFooter>
        {orphans.length > 0 ? (
          <>
            {cashAccounts.length === 0 && accounts.status === "ready" ? (
              <p className="captain-type-meta text-muted-foreground">
                {orphansCopy.emptyAccounts}{" "}
                <a
                  href="/accounts"
                  className="inline-flex min-h-11 items-center font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-[var(--captain-gold)] hover:underline"
                >
                  {orphansCopy.emptyAccountsCta}
                </a>
              </p>
            ) : (
              <div className="w-full space-y-1.5">
                <label
                  htmlFor="budget-orphans-account"
                  className="captain-field-label"
                >
                  {orphansCopy.accountLabel}
                </label>
                <select
                  id="budget-orphans-account"
                  data-testid="budget-orphans-account"
                  value={selectedAccountId}
                  disabled={busy || cashAccounts.length === 0}
                  onChange={(event) => setAccountId(event.target.value)}
                  className="captain-select captain-touch h-11 min-h-11 w-full min-w-0 text-base sm:h-10 sm:min-h-10 sm:text-sm"
                >
                  <option value="">{orphansCopy.accountPlaceholder}</option>
                  {cashAccounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {accountOptionLabel(account)}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <Button
              type="button"
              variant="destructive"
              className="captain-touch h-11 w-full"
              disabled={selectedCount === 0 || busy}
              data-testid="budget-orphans-delete"
              onClick={() => setConfirm(true)}
            >
              {orphansCopy.deleteSelected}
            </Button>
            <CaptainDecisionRow>
              <Button
                type="button"
                variant="outline"
                className={DISMISS_BUTTON_CLASS}
                onClick={() => handleOpenChange(false)}
              >
                {orphansCopy.close}
              </Button>
              <Button
                type="button"
                variant="gold"
                className="captain-touch h-11 min-h-11 w-full font-medium captain-bg-gold captain-bg-gold-hover captain-text-on-gold sm:h-10 sm:min-h-10"
                disabled={
                  selectedCount === 0 || !selectedAccountId.trim() || busy
                }
                data-testid="budget-orphans-assign"
                onClick={() => void assignSelected()}
              >
                {orphansCopy.assignSelected}
              </Button>
            </CaptainDecisionRow>
          </>
        ) : (
          <Button
            type="button"
            variant="outline"
            className={DISMISS_BUTTON_CLASS}
            onClick={() => handleOpenChange(false)}
          >
            {orphansCopy.close}
          </Button>
        )}
      </BudgetSheetFooter>
      <CaptainConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirm}
        title={orphansCopy.confirmTitle}
        description={orphansCopy.confirmDescription(selectedCount)}
        confirmLabel={orphansCopy.confirm(selectedCount)}
        cancelLabel={copy.form.cancel}
        variant="destructive"
        loading={deleting}
        confirmDisabled={selectedCount === 0}
        confirmTestId="budget-orphans-delete-confirm"
        onConfirm={() => void deleteSelected()}
      />
    </BudgetSheet>
  );
}

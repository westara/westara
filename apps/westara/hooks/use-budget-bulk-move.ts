"use client";

import { useTranslations } from "next-intl";
import { useCallback, useRef, useState } from "react";
import { BUDGET_BULK_PREVIEW_LIMIT } from "@/hooks/use-budget-bulk-select";
import { useLocalizeCaptainError } from "@/hooks/use-captain-error-toast";
import { extractCaptainErrorMeta } from "@/lib/api/captain-error-toast-shared";
import { fetchAccountsSettingsClient } from "@/lib/captain/accounts/accounts-client-shared";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import {
  type BudgetBulkPreviewRow,
  type BudgetBulkSummary,
  previewBudgetBulkSelection,
} from "@/lib/captain/budget/budget-bulk-delete-shared";
import { BUDGET_BULK_MOVE_MAX } from "@/lib/captain/budget/budget-bulk-move-shared";
import { accountsForActualsPicker } from "@/lib/captain/budget/budget-import-label-shared";
import { moveBudgetTransactionsClient } from "@/lib/captain/budget/budget-transactions-client-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";
import { toast } from "@/lib/captain/toast/captain-toast";

export type BudgetBulkMovePhase = "closed" | "confirm" | "running" | "error";

type UseBudgetBulkMoveArgs = {
  rows: readonly BudgetTransactionRow[];
  selected: ReadonlySet<string>;
  summary: BudgetBulkSummary;
  describeRow: (row: BudgetTransactionRow) => Omit<BudgetBulkPreviewRow, "id">;
  /** Reload the list from the server after a move. */
  refresh: () => void;
  clearSelection: () => void;
};

/**
 * Bulk "Konto ändern": one confirm, one request, all or nothing. The server
 * refuses the whole move on any bad row, so there is no partial result.
 */
export function useBudgetBulkMove({
  rows,
  selected,
  summary,
  describeRow,
  refresh,
  clearSelection,
}: UseBudgetBulkMoveArgs) {
  const t = useTranslations("budget.bulkDelete");
  const tError = useTranslations("common.error");
  const localizeError = useLocalizeCaptainError();
  const [phase, setPhase] = useState<BudgetBulkMovePhase>("closed");
  const [snapshot, setSnapshot] = useState<{
    ids: string[];
    summary: BudgetBulkSummary;
    preview: BudgetBulkPreviewRow[];
    previewMore: number;
  } | null>(null);
  const [accounts, setAccounts] = useState<AccountSettingsRow[]>([]);
  const [accountsLoaded, setAccountsLoaded] = useState(false);
  const [targetId, setTargetId] = useState("");
  const [message, setMessage] = useState("");
  const runningRef = useRef(false);

  const tooMany = selected.size > BUDGET_BULK_MOVE_MAX;
  // A Konto that already holds the whole selection would move nothing.
  const soleSource =
    snapshot &&
    snapshot.summary.unassignedCount === 0 &&
    snapshot.summary.accountIds.length === 1
      ? snapshot.summary.accountIds[0]
      : null;
  const targetOptions = soleSource
    ? accounts.filter((account) => account.id !== soleSource)
    : accounts;

  const request = useCallback(() => {
    if (selected.size === 0 || tooMany || runningRef.current) return;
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
    setTargetId("");
    setMessage("");
    setPhase("confirm");
    setAccountsLoaded(false);
    void fetchAccountsSettingsClient()
      .then((list) => setAccounts(accountsForActualsPicker(list)))
      .catch(() => setAccounts([]))
      .finally(() => setAccountsLoaded(true));
  }, [describeRow, rows, selected, summary, tooMany]);

  const close = useCallback(() => {
    if (runningRef.current) return;
    setPhase("closed");
    setSnapshot(null);
    setMessage("");
  }, []);

  /** After an error: back to the picker, keeping the selection. */
  const back = useCallback(() => {
    if (runningRef.current) return;
    setMessage("");
    setPhase("confirm");
  }, []);

  const confirm = useCallback(async () => {
    if (!snapshot || !targetId || runningRef.current) return;
    runningRef.current = true;
    setPhase("running");
    try {
      const moved = await moveBudgetTransactionsClient(snapshot.ids, targetId);
      runningRef.current = false;
      toast.success(t("moveSuccessToast", { count: moved }));
      clearSelection();
      refresh();
      setPhase("closed");
      setSnapshot(null);
    } catch (error) {
      runningRef.current = false;
      const meta = extractCaptainErrorMeta(error, t("moveDefaultError"));
      setMessage(
        meta.isNetworkFailure
          ? tError("network")
          : localizeError(meta.message, meta.code),
      );
      setPhase("error");
    }
  }, [clearSelection, localizeError, refresh, snapshot, t, tError, targetId]);

  return {
    phase,
    snapshot,
    accounts: targetOptions,
    accountsLoaded,
    targetId,
    setTargetId,
    message,
    tooMany,
    request,
    close,
    back,
    confirm,
  };
}

export type BudgetBulkMove = ReturnType<typeof useBudgetBulkMove>;

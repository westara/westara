"use client";

import type { ComponentProps } from "react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Label } from "@/components/ui/label";
import { accountOptionLabel } from "@/lib/captain/accounts/accounts-picker-client-shared";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import type { BudgetBulkT } from "@/lib/captain/budget/budget-bulk-delete-copy-shared";
import type { BudgetBulkPreviewRow } from "@/lib/captain/budget/budget-bulk-delete-shared";
import { CAPTAIN_DIALOG_ACTION_CLASS } from "@/lib/captain/core/ui-classes-shared";

export type BudgetBulkMoveDialogProps = {
  t: BudgetBulkT;
  phase: "closed" | "confirm" | "running" | "error";
  count: number;
  sumText: string;
  /** Names of the accounts the selection comes from. */
  sourceNames: string[];
  preview: BudgetBulkPreviewRow[];
  previewMore: number;
  accounts: readonly AccountSettingsRow[];
  accountsLoaded: boolean;
  targetId: string;
  message: string;
  finalFocus?: ComponentProps<typeof AlertDialogContent>["finalFocus"];
  onTargetChange: (id: string) => void;
  onConfirm: () => void;
  /** Error state: back to the picker to choose another Konto. */
  onBack: () => void;
  onClose: () => void;
};

/**
 * "Konto ändern" for the selection: pick the new Konto, check count, sum and
 * the first bookings, confirm once. Cancel and Esc move nothing; while the
 * request runs the dialog cannot be closed.
 */
export function BudgetBulkMoveDialog({
  t,
  phase,
  count,
  sumText,
  sourceNames,
  preview,
  previewMore,
  accounts,
  accountsLoaded,
  targetId,
  message,
  finalFocus,
  onTargetChange,
  onConfirm,
  onBack,
  onClose,
}: BudgetBulkMoveDialogProps) {
  const open = phase !== "closed";
  const running = phase === "running";
  const selectId = "budget-bulk-move-target";

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !running) onClose();
      }}
    >
      <AlertDialogContent size="lg" finalFocus={finalFocus}>
        {phase === "error" ? (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("moveErrorTitle")}</AlertDialogTitle>
              <AlertDialogDescription render={<div />}>
                <div role="alert" className="space-y-2">
                  <p>{t("moveErrorNothingMoved")}</p>
                  {message ? (
                    <p
                      className="text-destructive"
                      data-testid="budget-bulk-move-error"
                    >
                      {message}
                    </p>
                  ) : null}
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className={CAPTAIN_DIALOG_ACTION_CLASS}>
                {t("close")}
              </AlertDialogCancel>
              <AlertDialogAction
                type="button"
                className={CAPTAIN_DIALOG_ACTION_CLASS}
                data-testid="budget-bulk-move-back"
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  onBack();
                }}
              >
                {t("moveBack")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </>
        ) : open ? (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("moveTitle", { count })}</AlertDialogTitle>
              <AlertDialogDescription render={<div />}>
                <div className="space-y-1.5">
                  <Label htmlFor={selectId} className="text-sm text-foreground">
                    {t("moveTargetLabel")}
                  </Label>
                  <select
                    id={selectId}
                    data-testid="budget-bulk-move-target"
                    value={targetId}
                    disabled={running || !accountsLoaded}
                    onChange={(event) => onTargetChange(event.target.value)}
                    className="budget-form-select captain-touch h-11 w-full"
                  >
                    <option value="">{t("moveTargetPlaceholder")}</option>
                    {accounts.map((account) => (
                      <option key={account.id} value={account.id}>
                        {accountOptionLabel(account)}
                      </option>
                    ))}
                  </select>
                  {accountsLoaded && accounts.length === 0 ? (
                    <p
                      className="text-sm text-[var(--captain-crimson)]"
                      data-testid="budget-bulk-move-no-accounts"
                    >
                      {t("moveNoAccounts")}
                    </p>
                  ) : null}
                </div>
                <dl
                  className="mt-3 space-y-1 text-sm"
                  data-testid="budget-bulk-move-facts"
                >
                  <div className="flex justify-between gap-4">
                    <dt>{t("confirmCountLabel")}</dt>
                    <dd className="font-mono font-semibold tabular-nums text-foreground">
                      {count}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt>{t("confirmSumLabel")}</dt>
                    <dd className="font-mono font-semibold tabular-nums text-foreground">
                      {sumText}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt>{t("confirmAccountsLabel")}</dt>
                    <dd className="min-w-0 text-right text-foreground">
                      {sourceNames.join(", ") || "—"}
                    </dd>
                  </div>
                </dl>
                {preview.length > 0 ? (
                  <div className="mt-3">
                    <p className="text-xs font-medium uppercase tracking-wide">
                      {t("confirmPreviewLabel")}
                    </p>
                    <ul
                      className="mt-1 space-y-0.5 text-sm"
                      data-testid="budget-bulk-move-preview"
                    >
                      {preview.map((row) => (
                        <li
                          key={row.id}
                          className="flex justify-between gap-3 text-foreground"
                        >
                          <span className="min-w-0 truncate">
                            {row.label}
                            <span className="text-muted-foreground">
                              {" "}
                              · {row.date}
                            </span>
                          </span>
                          <span className="shrink-0 font-mono tabular-nums">
                            {row.amount}
                          </span>
                        </li>
                      ))}
                    </ul>
                    {previewMore > 0 ? (
                      <p className="mt-1 text-xs">
                        {t("confirmPreviewMore", { count: previewMore })}
                      </p>
                    ) : null}
                  </div>
                ) : null}
                <p className="mt-3">{t("moveWarning")}</p>
                {running ? (
                  <p className="mt-2" role="status">
                    {t("moveRunningTitle")}
                  </p>
                ) : null}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel
                className={CAPTAIN_DIALOG_ACTION_CLASS}
                disabled={running}
              >
                {t("cancel")}
              </AlertDialogCancel>
              <AlertDialogAction
                type="button"
                className={CAPTAIN_DIALOG_ACTION_CLASS}
                disabled={running || !targetId}
                data-testid="budget-bulk-move-confirm"
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  onConfirm();
                }}
              >
                {t("moveConfirmButton", { count })}
              </AlertDialogAction>
            </AlertDialogFooter>
          </>
        ) : null}
      </AlertDialogContent>
    </AlertDialog>
  );
}

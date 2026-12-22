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
import { Progress } from "@/components/ui/progress";
import type { BudgetBulkT } from "@/lib/captain/budget/budget-bulk-delete-copy-shared";
import type { BudgetBulkPreviewRow } from "@/lib/captain/budget/budget-bulk-delete-shared";
import { CAPTAIN_DIALOG_ACTION_CLASS } from "@/lib/captain/core/ui-classes-shared";
import { cn } from "@/lib/utils";

export type BudgetBulkDialogPhase = "closed" | "confirm" | "running" | "result";

export type BudgetBulkDialogResult = {
  kind: "success" | "error-nothing-deleted" | "partial" | "unverified";
  total: number;
  deletedCount: number;
  remainingCount: number;
  unverifiedCount: number;
  message: string;
};

export type BudgetBulkDeleteDialogProps = {
  t: BudgetBulkT;
  phase: BudgetBulkDialogPhase;
  /** Exact numbers of the frozen selection. */
  count: number;
  sumText: string;
  /** Formatted first / last booking date of the selection. */
  fromText: string | null;
  toText: string | null;
  /** Names of the accounts the selection touches. */
  accountNames: string[];
  /** Selected bookings that have no account. */
  unassignedCount: number;
  /** The first few bookings, so the user sees what goes. */
  preview: BudgetBulkPreviewRow[];
  previewMore: number;
  progress: { done: number; total: number };
  result: BudgetBulkDialogResult | null;
  /** Where focus goes when the dialog closes (the select toggle). */
  finalFocus?: ComponentProps<typeof AlertDialogContent>["finalFocus"];
  onConfirm: () => void;
  onRetry: () => void;
  onClose: () => void;
};

/**
 * One dialog for the whole run: confirm (count + sum), progress, and the
 * result. Cancel and Esc delete nothing. While running it cannot be closed.
 */
export function BudgetBulkDeleteDialog({
  t,
  phase,
  count,
  sumText,
  fromText,
  toText,
  accountNames,
  unassignedCount,
  preview,
  previewMore,
  progress,
  result,
  finalFocus,
  onConfirm,
  onRetry,
  onClose,
}: BudgetBulkDeleteDialogProps) {
  const open = phase !== "closed";
  const running = phase === "running";
  const failedRemaining = result
    ? result.remainingCount + result.unverifiedCount
    : 0;

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !running) onClose();
      }}
    >
      <AlertDialogContent size="lg" finalFocus={finalFocus}>
        {phase === "confirm" ? (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {t("confirmTitle", { count })}
              </AlertDialogTitle>
              <AlertDialogDescription render={<div />}>
                <dl
                  className="space-y-1 text-sm"
                  data-testid="budget-bulk-confirm-facts"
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
                  {fromText && toText ? (
                    <div className="flex justify-between gap-4">
                      <dt>{t("confirmRangeLabel")}</dt>
                      <dd className="font-mono tabular-nums text-foreground">
                        {fromText === toText
                          ? fromText
                          : t("confirmRange", { from: fromText, to: toText })}
                      </dd>
                    </div>
                  ) : null}
                  <div className="flex justify-between gap-4">
                    <dt>{t("confirmAccountsLabel")}</dt>
                    <dd className="min-w-0 text-right text-foreground">
                      {[
                        ...accountNames,
                        ...(unassignedCount > 0
                          ? [t("confirmNoAccount", { count: unassignedCount })]
                          : []),
                      ].join(", ") || "—"}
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
                      data-testid="budget-bulk-confirm-preview"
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
                <p className="mt-3">{t("confirmWarning")}</p>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className={CAPTAIN_DIALOG_ACTION_CLASS}>
                {t("cancel")}
              </AlertDialogCancel>
              <AlertDialogAction
                type="button"
                variant="destructive"
                className={cn(
                  CAPTAIN_DIALOG_ACTION_CLASS,
                  "captain-button-destructive",
                )}
                data-testid="budget-bulk-confirm"
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  onConfirm();
                }}
              >
                {t("confirmButton", { count })}
              </AlertDialogAction>
            </AlertDialogFooter>
          </>
        ) : null}

        {phase === "running" ? (
          <AlertDialogHeader>
            <AlertDialogTitle>{t("runningTitle")}</AlertDialogTitle>
            <AlertDialogDescription render={<div />}>
              <Progress
                value={progress.done}
                max={Math.max(1, progress.total)}
                className="h-1.5 bg-muted"
                indicatorClassName="bg-[var(--captain-gold)]"
                aria-label={t("runningTitle")}
              />
              <p className="mt-2 font-mono tabular-nums" role="status">
                {t("runningProgress", {
                  done: progress.done,
                  total: progress.total,
                })}
              </p>
            </AlertDialogDescription>
          </AlertDialogHeader>
        ) : null}

        {phase === "result" && result ? (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {result.kind === "error-nothing-deleted"
                  ? t("errorTitle")
                  : result.kind === "partial"
                    ? t("partialTitle")
                    : t("unverifiedTitle")}
              </AlertDialogTitle>
              <AlertDialogDescription render={<div />}>
                <div role="alert" className="space-y-2">
                  {result.kind === "error-nothing-deleted" ? (
                    <p>{t("errorNothingDeleted")}</p>
                  ) : null}
                  {result.kind === "partial" ? (
                    <p>
                      {t("partialBody", {
                        deleted: result.deletedCount,
                        total: result.total,
                        remaining: failedRemaining,
                      })}
                    </p>
                  ) : null}
                  {result.kind === "unverified" ? (
                    <p>
                      {t("unverifiedBody", { count: result.unverifiedCount })}
                    </p>
                  ) : null}
                  {result.message ? (
                    <p className="text-destructive">{result.message}</p>
                  ) : null}
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className={CAPTAIN_DIALOG_ACTION_CLASS}>
                {t("close")}
              </AlertDialogCancel>
              {result.kind !== "unverified" && failedRemaining > 0 ? (
                <AlertDialogAction
                  type="button"
                  variant="destructive"
                  className={cn(
                    CAPTAIN_DIALOG_ACTION_CLASS,
                    "captain-button-destructive",
                  )}
                  data-testid="budget-bulk-retry"
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    onRetry();
                  }}
                >
                  {result.kind === "error-nothing-deleted"
                    ? t("retry")
                    : t("retryRemaining", { count: failedRemaining })}
                </AlertDialogAction>
              ) : null}
            </AlertDialogFooter>
          </>
        ) : null}
      </AlertDialogContent>
    </AlertDialog>
  );
}

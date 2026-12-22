"use client";

import { useTranslations } from "next-intl";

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
import type { BankCsvStaleCashConfirm } from "@/hooks/use-bank-csv-stale-cash-confirm";
import { CAPTAIN_DIALOG_ACTION_CLASS } from "@/lib/captain/core/ui-classes-shared";

/**
 * #360 S3-6: force an older Bargeld figure only on an explicit "Überschreiben".
 * Cancel, Esc and an outside click all answer no. Same look and title/button
 * copy as the Bargeld snapshot (`import.cash.stale*`).
 */
export function BankCsvStaleCashDialog({
  confirm,
}: {
  confirm: BankCsvStaleCashConfirm;
}) {
  const t = useTranslations("import");
  return (
    <AlertDialog
      open={confirm.message != null}
      onOpenChange={(next) => {
        if (!next) confirm.settle(false);
      }}
    >
      <AlertDialogContent className="max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>{t("cash.staleTitle")}</AlertDialogTitle>
          <AlertDialogDescription>{confirm.message}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className={CAPTAIN_DIALOG_ACTION_CLASS}>
            {t("cash.staleCancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            type="button"
            className={CAPTAIN_DIALOG_ACTION_CLASS}
            data-testid="bank-csv-stale-cash-confirm"
            onClick={(event) => {
              event.preventDefault();
              confirm.settle(true);
            }}
          >
            {t("cash.staleForce")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

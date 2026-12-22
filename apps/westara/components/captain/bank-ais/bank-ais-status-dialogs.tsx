"use client";

import { Loader2 } from "lucide-react";
import Link from "next/link";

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
import type { useBankAisCopy } from "@/hooks/use-bank-ais-copy";
import { BANK_AIS_DISCONNECT_HELP_HREF } from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import { CAPTAIN_DIALOG_ACTION_CLASS } from "@/lib/captain/core/ui-classes-shared";

type BankAisCopy = ReturnType<typeof useBankAisCopy>;

type BankAisStatusDialogsProps = {
  copy: BankAisCopy;
  busy: boolean;
  unlinkOpen: boolean;
  onUnlinkOpenChange: (open: boolean) => void;
  onConfirmUnlink: () => void;
};

export function BankAisStatusDialogs({
  copy,
  busy,
  unlinkOpen,
  onUnlinkOpenChange,
  onConfirmUnlink,
}: BankAisStatusDialogsProps) {
  return (
    <AlertDialog
      open={unlinkOpen}
      onOpenChange={(open) => {
        if (busy) return;
        onUnlinkOpenChange(open);
      }}
    >
      <AlertDialogContent className="max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>{copy.unlinkTitle}</AlertDialogTitle>
          <AlertDialogDescription>
            {copy.unlinkDescription}
          </AlertDialogDescription>
          <Link
            href={BANK_AIS_DISCONNECT_HELP_HREF}
            className="captain-touch captain-focus-ring inline-flex min-h-11 items-center captain-type-meta text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          >
            {copy.disconnectHelpLink}
          </Link>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel
            disabled={busy}
            className={CAPTAIN_DIALOG_ACTION_CLASS}
          >
            {copy.cancel}
          </AlertDialogCancel>
          <AlertDialogAction
            type="button"
            className={CAPTAIN_DIALOG_ACTION_CLASS}
            disabled={busy}
            aria-busy={busy}
            data-testid="bank-ais-unlink-confirm"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onConfirmUnlink();
            }}
          >
            {busy ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : null}
            {copy.unlink}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

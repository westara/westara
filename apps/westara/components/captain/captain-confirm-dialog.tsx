"use client";

import type { ComponentProps, ReactNode } from "react";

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
import { DialogChromeText } from "@/components/ui/dialog-chrome-text";
import { CAPTAIN_DIALOG_ACTION_CLASS } from "@/lib/captain/core/ui-classes-shared";
import { cn } from "@/lib/utils";

type CaptainConfirmDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "destructive" | "default";
  loading?: boolean;
  confirmDisabled?: boolean;
  confirmTestId?: string;
  size?: "default" | "sm" | "lg";
  /** Where focus goes on close, e.g. when the opener unmounted on success. */
  finalFocus?: ComponentProps<typeof AlertDialogContent>["finalFocus"];
  onConfirm: () => void | Promise<void>;
};

export function CaptainConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel,
  variant = "default",
  loading = false,
  confirmDisabled = false,
  confirmTestId,
  size = "default",
  finalFocus,
  onConfirm,
}: CaptainConfirmDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent size={size} finalFocus={finalFocus}>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {description ? (
            typeof description === "string" ? (
              <AlertDialogDescription>{description}</AlertDialogDescription>
            ) : (
              <div className="text-sm text-muted-foreground">{description}</div>
            )
          ) : null}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel
            disabled={loading}
            className={CAPTAIN_DIALOG_ACTION_CLASS}
          >
            {cancelLabel ?? <DialogChromeText messageKey="dialog.cancel" />}
          </AlertDialogCancel>
          <AlertDialogAction
            type="button"
            variant={variant === "destructive" ? "destructive" : "default"}
            className={cn(
              CAPTAIN_DIALOG_ACTION_CLASS,
              variant === "destructive" && "captain-button-destructive",
              variant === "default" &&
                "captain-bg-gold captain-bg-gold-hover captain-text-on-gold",
            )}
            disabled={loading || confirmDisabled}
            aria-busy={loading}
            data-testid={confirmTestId}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              void onConfirm();
            }}
          >
            {confirmLabel ?? <DialogChromeText messageKey="dialog.confirm" />}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

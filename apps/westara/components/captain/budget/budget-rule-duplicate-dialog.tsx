"use client";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useBudgetAutopilotCopy } from "@/hooks/use-budget-autopilot-copy";
import { CAPTAIN_DIALOG_ACTION_CLASS } from "@/lib/captain/core/ui-classes-shared";
import { cn } from "@/lib/utils";

export type BudgetRuleDuplicateAction = "open" | "adopt" | "cancel";

type BudgetRuleDuplicateDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  loading?: boolean;
  onAction: (action: BudgetRuleDuplicateAction) => void;
};

export function BudgetRuleDuplicateDialog({
  open,
  onOpenChange,
  loading = false,
  onAction,
}: BudgetRuleDuplicateDialogProps) {
  const copy = useBudgetAutopilotCopy();

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent size="sm">
        <AlertDialogHeader>
          <AlertDialogTitle>{copy.duplicateExistsTitle}</AlertDialogTitle>
          <AlertDialogDescription>
            {copy.duplicateExistsDescription}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="flex-col gap-2 sm:flex-col">
          <Button
            type="button"
            className={cn(
              CAPTAIN_DIALOG_ACTION_CLASS,
              "captain-bg-gold captain-bg-gold-hover captain-text-on-gold w-full",
            )}
            disabled={loading}
            data-testid="budget-rule-duplicate-open"
            onClick={() => onAction("open")}
          >
            {copy.duplicateExistsOpen}
          </Button>
          <Button
            type="button"
            variant="outline"
            className={cn(CAPTAIN_DIALOG_ACTION_CLASS, "w-full")}
            disabled={loading}
            data-testid="budget-rule-duplicate-adopt"
            onClick={() => onAction("adopt")}
          >
            {copy.duplicateExistsAdoptCategory}
          </Button>
          <AlertDialogCancel
            disabled={loading}
            className={cn(CAPTAIN_DIALOG_ACTION_CLASS, "w-full")}
            onClick={() => onAction("cancel")}
          >
            {copy.duplicateExistsCancel}
          </AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

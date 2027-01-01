"use client";

import { Copy } from "lucide-react";
import { CaptainDeleteButton } from "@/components/captain/captain-delete-button";

import { Button } from "@/components/ui/button";

/** Copy and delete, above the save row of an open booking. */
export function BudgetTransactionRowActions({
  duplicateLabel,
  duplicateAria,
  deleteLabel,
  deleteAria,
  onDuplicate,
  onDelete,
}: {
  duplicateLabel: string;
  duplicateAria: string;
  deleteLabel: string;
  deleteAria: string;
  onDuplicate?: () => void;
  onDelete?: () => void;
}) {
  if (!onDuplicate && !onDelete) return null;
  return (
    <div className="flex w-full gap-2">
      {onDuplicate ? (
        <Button
          type="button"
          variant="outline"
          className="captain-touch h-11 min-h-11 flex-1 gap-2 sm:h-10 sm:min-h-10"
          data-testid="budget-tx-duplicate"
          aria-label={duplicateAria}
          onClick={onDuplicate}
        >
          <Copy className="size-4" aria-hidden />
          {duplicateLabel}
        </Button>
      ) : null}
      {onDelete ? (
        <CaptainDeleteButton
          className="w-auto flex-1"
          data-testid="budget-tx-delete"
          aria-label={deleteAria}
          onClick={onDelete}
        >
          {deleteLabel}
        </CaptainDeleteButton>
      ) : null}
    </div>
  );
}

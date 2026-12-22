"use client";

import { useState } from "react";

import { CaptainConfirmDialog } from "@/components/captain/captain-confirm-dialog";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { clearBudgetPlannedYearClient } from "@/lib/captain/budget/budget-clear-year-client-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";

type BudgetClearYearDialogProps = {
  year: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCleared: (rows?: BudgetEntryRow[]) => void;
};

export function BudgetClearYearDialog({
  year,
  open,
  onOpenChange,
  onCleared,
}: BudgetClearYearDialogProps) {
  const d = useBudgetCopy().draftFromActuals;
  const [loading, setLoading] = useState(false);

  async function confirm() {
    await withBusy(setLoading, async () => {
      try {
        const result = await clearBudgetPlannedYearClient(year);
        toast.success(d.toast.yearCleared(year, result.cleared));
        onCleared(result.rows);
        onOpenChange(false);
      } catch {
        toast.error(d.toast.clearFailed);
      }
    });
  }

  return (
    <CaptainConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={d.clearYearTitle(year)}
      description={d.clearYearDescription(year)}
      confirmLabel={d.clearYearConfirm(year)}
      variant="destructive"
      loading={loading}
      confirmTestId="budget-clear-year-confirm"
      onConfirm={() => void confirm()}
    />
  );
}

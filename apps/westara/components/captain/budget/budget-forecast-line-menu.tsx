"use client";

import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { CaptainConfirmDialog } from "@/components/captain/captain-confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { deleteBudgetPlannedLineClient } from "@/lib/captain/budget/budget-delete-line-client-shared";
import type { YearForecastLine } from "@/lib/captain/budget/budget-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

type BudgetForecastLineMenuProps = {
  year: number;
  line: YearForecastLine;
  onRemoved: (deleted: number) => void;
  onReclassify?: (line: YearForecastLine) => void;
  /** Override the 44px trigger (mobile list rows keep a 32px glyph + expanded hit). */
  triggerClassName?: string;
};

export function BudgetForecastLineMenu({
  year,
  line,
  onRemoved,
  onReclassify,
  triggerClassName,
}: BudgetForecastLineMenuProps) {
  const budgetCopy = useBudgetCopy();
  const grid = budgetCopy.forecastGrid;
  const categoryLabel = budgetCopy.categoryLabel(line.category);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [removing, setRemoving] = useState(false);

  async function confirmRemove() {
    await withBusy(setRemoving, async () => {
      try {
        const deleted = await deleteBudgetPlannedLineClient({
          year,
          category: line.category,
          flow: line.flow,
          entryKind: line.entryKind,
          recurrence: line.recurrence,
        });
        onRemoved(deleted);
        toast.success(budgetCopy.toast.lineRemoved(deleted));
        setConfirmOpen(false);
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : budgetCopy.toast.couldNotRemoveLine,
        );
      }
    });
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          className={cn(
            "captain-touch inline-flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground/45 transition-opacity duration-captain-whisper hover:bg-muted/40 hover:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/35 md:size-8",
            !triggerClassName &&
              "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 motion-reduce:opacity-100 motion-reduce:transition-none",
            triggerClassName,
          )}
          aria-label={grid.removePlanLineAria(categoryLabel)}
        >
          <MoreHorizontal className="size-3.5" aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          {onReclassify ? (
            // Opens the dedicated lightweight BudgetReclassifySheet for menu action
            <DropdownMenuItem onClick={() => onReclassify(line)}>
              <Pencil className="size-4" aria-hidden />
              {grid.reclassifyLine}
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem
            variant="destructive"
            onClick={() => setConfirmOpen(true)}
          >
            <Trash2 className="size-4" aria-hidden />
            {grid.removePlanLine}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <CaptainConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={grid.deleteLine.title(categoryLabel, year)}
        description={grid.deleteLine.description(categoryLabel, year)}
        confirmLabel={grid.deleteLine.confirm}
        variant="destructive"
        loading={removing}
        onConfirm={() => void confirmRemove()}
      />
    </>
  );
}

"use client";

import { Pencil, Plus } from "lucide-react";

import { CaptainGhostOverflowButton } from "@/components/captain/captain-ghost-overflow-button";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CaptainExportIcon } from "@/lib/captain/core/transfer-icons-shared";
import { cn } from "@/lib/utils";

type BudgetPageToolbarProps = {
  onAddExpense: () => void;
  onEditBudget: () => void;
  onExport: () => void;
  exportDisabled?: boolean;
  className?: string;
};

export function BudgetPageToolbar({
  onAddExpense,
  onEditBudget,
  onExport,
  exportDisabled = false,
  className,
}: BudgetPageToolbarProps) {
  return (
    <div
      className={cn(
        "budget-page-toolbar flex items-center justify-end gap-2",
        className,
      )}
    >
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label="Budget actions"
          title="Actions"
          render={<CaptainGhostOverflowButton />}
        />
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuItem onClick={onEditBudget}>
            <Pencil className="size-4" aria-hidden />
            Edit budget line
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onExport} disabled={exportDisabled}>
            <CaptainExportIcon className="size-4" aria-hidden />
            Export report
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Button
        variant="gold"
        size="sm"
        className="captain-touch h-10 gap-1.5 captain-bg-gold captain-bg-gold-hover captain-text-on-gold"
        onClick={onAddExpense}
      >
        <Plus className="size-4" aria-hidden />
        <span className="hidden sm:inline">Log spending</span>
        <span className="sm:hidden">Log</span>
      </Button>
    </div>
  );
}

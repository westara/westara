"use client";

import { List, Shapes } from "lucide-react";
import type { ReactNode } from "react";

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { ContractListView } from "@/lib/captain/contracts/contracts-table-shared";
import { cn } from "@/lib/utils";

type BudgetContractsViewToggleProps = {
  value: ContractListView;
  onChange: (view: ContractListView) => void;
  viewAria: string;
  viewList: string;
  viewByCategory: string;
};

export function BudgetContractsViewToggle({
  value,
  onChange,
  viewAria,
  viewList,
  viewByCategory,
}: BudgetContractsViewToggleProps) {
  return (
    <fieldset
      aria-label={viewAria}
      className="hidden h-11 shrink-0 items-center rounded-full border border-border/55 bg-muted/25 dark:bg-[var(--surface-2)] p-0 sm:h-10 sm:p-0.5 md:inline-flex"
      data-testid="contracts-view-toggle"
    >
      <legend className="sr-only">{viewAria}</legend>
      <ViewIconButton
        pressed={value === "list"}
        label={viewList}
        testId="contracts-view-list"
        onClick={() => onChange("list")}
      >
        <List className="size-3.5" strokeWidth={1.75} aria-hidden />
      </ViewIconButton>
      <ViewIconButton
        pressed={value === "category"}
        label={viewByCategory}
        testId="contracts-view-category"
        onClick={() => onChange("category")}
      >
        <Shapes className="size-3.5" strokeWidth={1.75} aria-hidden />
      </ViewIconButton>
    </fieldset>
  );
}

/** Phone segment. The header control stays icon-only from md up. */
export function BudgetContractsMobileViewToggle({
  value,
  onChange,
  viewAria,
  viewList,
  viewByCategory,
}: BudgetContractsViewToggleProps) {
  return (
    <div className="captain-mobile-only">
      <fieldset
        aria-label={viewAria}
        className="m-0 flex min-w-0 gap-1 rounded-full border border-border/55 bg-muted/25 dark:bg-[var(--surface-2)] p-1"
        data-testid="contracts-mobile-view-toggle"
      >
        <legend className="sr-only">{viewAria}</legend>
        <button
          type="button"
          aria-pressed={value === "list"}
          onClick={() => onChange("list")}
          className={cn(
            "captain-focus-ring min-h-11 flex-1 rounded-full px-3 text-sm font-medium",
            value === "list"
              ? "bg-[var(--surface-3)] text-foreground shadow-sm"
              : "text-muted-foreground",
          )}
        >
          {viewList}
        </button>
        <button
          type="button"
          aria-pressed={value === "category"}
          onClick={() => onChange("category")}
          className={cn(
            "captain-focus-ring min-h-11 flex-1 rounded-full px-3 text-sm font-medium",
            value === "category"
              ? "bg-[var(--surface-3)] text-foreground shadow-sm"
              : "text-muted-foreground",
          )}
        >
          {viewByCategory}
        </button>
      </fieldset>
    </div>
  );
}

function ViewIconButton({
  pressed,
  label,
  testId,
  onClick,
  children,
}: {
  pressed: boolean;
  label: string;
  testId: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-pressed={pressed}
            aria-label={label}
            data-testid={testId}
            onClick={onClick}
            className={cn(
              "captain-touch captain-focus-ring inline-flex size-11 items-center justify-center rounded-full sm:size-9",
              "transition-colors duration-captain-whisper ease-captain-calm",
              pressed
                ? "bg-[var(--surface-3)] text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent side="bottom" align="center" hideArrow>
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

"use client";

import { ChevronDown, type LucideIcon } from "lucide-react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { TransactionBadge } from "@/components/ui/transaction-badge";
import type { TransactionType } from "@/lib/captain/core/types";
import { cn } from "@/lib/utils";

export type LogbookEditTypeMenuOption = {
  value: string;
  label: string;
  icon?: LucideIcon;
};

type LogbookEditTypeMenuProps = {
  value: TransactionType | string;
  options: LogbookEditTypeMenuOption[];
  onChange: (next: TransactionType) => void;
  disabled?: boolean;
  ariaLabel: string;
  className?: string;
  /**
   * Phone edit sheets need a 44px field that opens downward.
   * The compact badge stays beside the title on a wide sheet.
   */
  density?: "compact" | "touch";
};

/**
 * Edit-sheet header type control: localized badge + accessible dropdown
 * (same icon language as the logbook table).
 */
export function LogbookEditTypeMenu({
  value,
  options,
  onChange,
  disabled = false,
  ariaLabel,
  className,
  density = "compact",
}: LogbookEditTypeMenuProps) {
  const touch = density === "touch";
  const selected = options.find((option) => option.value === value) ?? null;
  const selectedLabel = selected?.label ?? value;
  const SelectedIcon = selected?.icon;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        type="button"
        data-testid="logbook-type-select"
        disabled={disabled}
        aria-label={ariaLabel}
        className={cn(
          "captain-focus-ring outline-none",
          "disabled:pointer-events-none disabled:opacity-50",
          touch
            ? "captain-touch flex h-11 min-h-11 w-full items-center justify-between gap-3 rounded-[calc(var(--radius)*0.9)] border border-border/80 bg-[var(--surface-subtle)] px-4 text-base font-medium text-foreground"
            : "inline-flex min-h-10 shrink-0 items-center gap-1 rounded-full py-1 pr-1 transition-opacity hover:opacity-90",
          className,
        )}
      >
        {touch ? (
          <span className="flex min-w-0 items-center gap-2.5">
            {SelectedIcon ? (
              <SelectedIcon
                className="size-5 shrink-0 text-muted-foreground"
                aria-hidden
              />
            ) : null}
            <span className="truncate">{selectedLabel}</span>
          </span>
        ) : (
          <TransactionBadge type={value} label={selectedLabel} size="md" />
        )}
        <ChevronDown
          className={cn(
            "shrink-0 text-muted-foreground",
            touch ? "size-5" : "size-4 opacity-70",
          )}
          aria-hidden
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        side="bottom"
        sideOffset={8}
        collisionPadding={16}
        // Stay under the finger. Flipping above a bottom-sheet header
        // parks the list in the status-bar gap.
        collisionAvoidance={{
          side: "shift",
          align: "shift",
          fallbackAxisSide: "none",
        }}
        className={cn(touch ? "w-(--anchor-width)" : "min-w-44")}
      >
        <DropdownMenuRadioGroup
          value={value}
          onValueChange={(next) => onChange(next as TransactionType)}
        >
          {options.map((option) => {
            const TypeIcon = option.icon;
            return (
              <DropdownMenuRadioItem
                key={option.value}
                value={option.value}
                className={
                  touch
                    ? "min-h-11 gap-3 py-2.5 pr-10 pl-3 text-base"
                    : undefined
                }
              >
                {TypeIcon ? (
                  <TypeIcon
                    className={cn(
                      "text-muted-foreground",
                      touch ? "size-5" : "size-4",
                    )}
                    aria-hidden
                  />
                ) : null}
                {option.label}
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * Cash has three short types and keeps a lens.
 * A brokerage list is eight labels. A full-width sliding lens gives each
 * one a few dozen pixels, then overflow-wrap stacks every letter.
 */
const LOGBOOK_TYPE_LENS_MAX = 3;

export function LogbookTypeControl({
  value,
  options,
  onChange,
  disabled = false,
  ariaLabel,
  className,
}: {
  value: TransactionType | string;
  options: LogbookEditTypeMenuOption[];
  onChange: (next: TransactionType) => void;
  disabled?: boolean;
  ariaLabel: string;
  className?: string;
}) {
  if (options.length > LOGBOOK_TYPE_LENS_MAX) {
    return (
      <LogbookEditTypeMenu
        density="touch"
        value={value}
        options={options}
        onChange={onChange}
        disabled={disabled}
        ariaLabel={ariaLabel}
        className={className}
      />
    );
  }

  return (
    <SegmentedControl
      aria-label={ariaLabel}
      className={cn("captain-segmented--calm", className)}
      options={options}
      value={value}
      onChange={(next) => onChange(next as TransactionType)}
      disabled={disabled}
    />
  );
}

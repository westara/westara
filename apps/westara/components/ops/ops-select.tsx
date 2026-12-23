"use client";

import { ChevronDown } from "lucide-react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export type OpsSelectOption<T extends string = string> = {
  value: T;
  label: string;
  description?: string;
  disabled?: boolean;
};

export type OpsSelectGroup<T extends string = string> = {
  label: string;
  options: readonly OpsSelectOption<T>[];
};

type OpsSelectProps<T extends string = string> = {
  id?: string;
  value: T;
  onValueChange: (value: T) => void;
  options: readonly OpsSelectOption<T>[];
  groups?: readonly OpsSelectGroup<T>[];
  placeholder?: string;
  disabled?: boolean;
  /** `sm` = 36px (toolbars & tables), `default` = 40px (form fields). */
  size?: "sm" | "default";
  align?: "start" | "end";
  className?: string;
  contentClassName?: string;
  "aria-label"?: string;
  "data-testid"?: string;
};

function OpsSelectOptionItem<T extends string>({
  opt,
}: {
  opt: OpsSelectOption<T>;
}) {
  return (
    <DropdownMenuRadioItem
      value={opt.value}
      disabled={opt.disabled}
      className="min-h-9 cursor-pointer rounded-md py-1.5 pl-2.5 pr-8 text-sm text-[var(--ops-fg)] transition-colors data-highlighted:bg-[var(--ops-hover)] data-highlighted:text-[var(--ops-fg)] data-checked:font-medium [&_[data-slot=dropdown-menu-radio-item-indicator]_svg]:text-[var(--ops-accent)]"
    >
      <span className="flex min-w-0 flex-col">
        <span className="leading-snug">{opt.label}</span>
        {opt.description ? (
          <span className="text-xs font-normal text-[var(--ops-muted)]">
            {opt.description}
          </span>
        ) : null}
      </span>
    </DropdownMenuRadioItem>
  );
}

/**
 * Unified portaled select for Captain Ops (`ops-surface` / `ops-sheet`).
 * Replaces raw `<select>` elements so text centers cleanly, chevrons stay crisp,
 * and wide option labels expand cleanly in a portaled dark/light popover.
 */
export function OpsSelect<T extends string = string>({
  id,
  value,
  onValueChange,
  options,
  groups,
  placeholder = "Select…",
  disabled = false,
  size = "default",
  align = "start",
  className,
  contentClassName,
  "aria-label": ariaLabel,
  "data-testid": testId,
}: OpsSelectProps<T>) {
  const selected =
    options.find((opt) => opt.value === value) ??
    groups?.flatMap((g) => g.options).find((opt) => opt.value === value);
  const displayLabel = selected?.label ?? placeholder;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        id={id}
        type="button"
        disabled={disabled}
        title={displayLabel}
        aria-label={ariaLabel}
        data-testid={testId}
        className={cn(
          "group/ops-select captain-focus-ring inline-flex min-w-0 items-center justify-between gap-2 rounded-lg border border-[var(--ops-border)] bg-[var(--ops-bg)] px-3 text-left text-sm text-[var(--ops-fg)] transition-[border-color,background-color] duration-150 ease-out hover:border-[color-mix(in_srgb,var(--ops-fg)_28%,var(--ops-border))] hover:bg-[var(--ops-hover)]/65 data-popup-open:border-[var(--ops-accent)]/60 data-popup-open:bg-[var(--ops-panel)] disabled:cursor-not-allowed disabled:opacity-50",
          size === "sm" ? "h-10 sm:h-9" : "h-11 sm:h-10",
          className,
        )}
      >
        <span
          className={cn(
            "min-w-0 flex-1 truncate leading-snug",
            !selected && "text-[var(--ops-muted)]",
          )}
        >
          {displayLabel}
        </span>
        <ChevronDown
          className="size-4 shrink-0 text-[var(--ops-muted)] transition-transform duration-150 group-data-popup-open/ops-select:rotate-180 motion-reduce:transition-none"
          aria-hidden
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align={align}
        sideOffset={6}
        collisionPadding={8}
        className={cn(
          "ops-surface z-50 max-h-[min(20rem,var(--available-height))] w-auto min-w-(--anchor-width) max-w-[min(24rem,calc(100vw-2rem))] rounded-lg border border-[var(--ops-border)] bg-[var(--ops-panel)] p-1 text-[var(--ops-fg)] shadow-lg ring-0",
          contentClassName,
        )}
      >
        <DropdownMenuRadioGroup
          value={value}
          onValueChange={(next) => {
            if (typeof next === "string") onValueChange(next as T);
          }}
        >
          {options.map((opt) => (
            <OpsSelectOptionItem key={opt.value} opt={opt} />
          ))}
          {groups?.map((group, idx) => (
            <DropdownMenuGroup key={group.label}>
              {options.length > 0 || idx > 0 ? (
                <DropdownMenuSeparator className="bg-[var(--ops-border)]" />
              ) : null}
              <DropdownMenuLabel className="px-2.5 py-1 text-[11px] font-medium uppercase tracking-wider text-[var(--ops-muted)]">
                {group.label}
              </DropdownMenuLabel>
              {group.options.map((opt) => (
                <OpsSelectOptionItem key={opt.value} opt={opt} />
              ))}
            </DropdownMenuGroup>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

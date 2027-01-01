"use client";

import type { LucideIcon } from "lucide-react";

import { SegmentedControl } from "@/components/ui/segmented-control";
import { cn } from "@/lib/utils";

export type BridgeInstrumentModeOption<T extends string = string> = {
  id: T;
  label: string;
  /** Omit to show `label` as the button face (household month). */
  icon?: LucideIcon;
};

type BridgeInstrumentModeToggleProps<T extends string> = {
  options: readonly [
    BridgeInstrumentModeOption<T>,
    BridgeInstrumentModeOption<T>,
  ];
  value: T;
  onChange: (next: T) => void;
  /** Group label for screen readers (fieldset legend). */
  ariaLabel: string;
  className?: string;
};

/**
 * Two-way view picker in a card header (allocation, cashflow, categories).
 * The app's one switch, in its compact size: an icon pair, or words when no
 * icon is passed.
 */
export function BridgeInstrumentModeToggle<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className,
}: BridgeInstrumentModeToggleProps<T>) {
  const textMode = options.every((option) => option.icon == null);
  return (
    <SegmentedControl
      size="compact"
      className={cn(
        "bridge-mode-toggle",
        textMode && "bridge-mode-toggle--text",
        className,
      )}
      aria-label={ariaLabel}
      value={value}
      options={options.map((option) => ({
        value: option.id,
        label: option.label,
        icon: option.icon,
        iconOnly: option.icon != null,
      }))}
      onChange={(next) => {
        if (next !== value) onChange(next);
      }}
    />
  );
}

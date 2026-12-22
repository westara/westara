"use client";

import type { LucideIcon } from "lucide-react";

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
 * Subtle 2-way mode control for Bridge instruments (allocation · cashflow).
 * Icon pair, or labeled text when no icon is passed.
 * Not a boolean switch — A | B view picker with soft active fill.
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
    <fieldset
      className={cn(
        "bridge-mode-toggle",
        textMode && "bridge-mode-toggle--text",
        className,
      )}
    >
      <legend className="sr-only">{ariaLabel}</legend>
      <div className="bridge-mode-toggle__track" role="presentation">
        {options.map((option) => {
          const active = value === option.id;
          const Icon = option.icon;
          return (
            <button
              key={option.id}
              type="button"
              className={cn(
                // Desktop face is 40px; phones add ::after 44px (≤639px).
                // Avoid .captain-touch (forces min-height until 768px).
                "bridge-mode-toggle__btn captain-focus-ring",
                active && "bridge-mode-toggle__btn--active",
              )}
              aria-pressed={active}
              aria-label={textMode ? undefined : option.label}
              title={textMode ? undefined : option.label}
              onClick={() => {
                if (!active) onChange(option.id);
              }}
            >
              {textMode || Icon == null ? (
                <span className="bridge-mode-toggle__label">
                  {option.label}
                </span>
              ) : (
                <Icon
                  className="bridge-mode-toggle__icon"
                  aria-hidden
                  strokeWidth={1.75}
                />
              )}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

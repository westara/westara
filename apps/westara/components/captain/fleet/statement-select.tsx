"use client";

import { Check, ChevronDown } from "lucide-react";
import { useState } from "react";

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export const INPUT_CLASS = "budget-form-input h-11 w-full";
export const SELECT_CLASS = "budget-form-select captain-touch h-11 w-full";
export const DATE_CLASS = "budget-form-input budget-form-date h-11 w-full py-0";
/** Same label as the app's money field, so a row of fields lines up. */
export const LABEL_CLASS =
  "budget-form-label text-xs font-medium tracking-normal normal-case";

export type StatementSelectOption = {
  value: string;
  label: string;
};

/** Standard Westara sheet dropdown (Popover + budget-form-select + gold check). */
export function StatementSelect({
  id,
  label,
  value,
  options,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  options: readonly StatementSelectOption[];
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === value);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        id={id}
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={cn(
          SELECT_CLASS,
          "captain-focus-ring inline-flex items-center justify-between gap-2 text-left",
        )}
      >
        <span className="min-w-0 flex-1 truncate font-medium text-foreground">
          {selected?.label ?? ""}
        </span>
        <ChevronDown
          className={cn(
            "size-4 shrink-0 text-muted-foreground/60 transition-transform",
            open && "rotate-180",
          )}
          aria-hidden
        />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        side="bottom"
        sideOffset={4}
        className="z-[60] max-h-60 w-[var(--anchor-width)] overflow-y-auto overscroll-y-contain p-1"
      >
        <div role="listbox" aria-label={label} className="space-y-0.5">
          {options.map((option) => {
            const active = option.value === value;
            return (
              <button
                key={option.value}
                type="button"
                role="option"
                aria-selected={active}
                className={cn(
                  "flex min-h-10 w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-sm font-medium text-foreground transition-colors",
                  "hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/35",
                  active && "bg-[var(--captain-gold)]/[0.08]",
                )}
                onClick={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
              >
                <span className="min-w-0 flex-1 truncate">{option.label}</span>
                {active ? (
                  <Check
                    className="size-3.5 shrink-0 text-[var(--captain-gold)]"
                    aria-hidden
                  />
                ) : null}
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

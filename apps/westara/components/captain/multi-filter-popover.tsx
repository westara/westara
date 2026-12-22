"use client";

import { Check, ChevronDown } from "lucide-react";
import { useLocale, useMessages } from "next-intl";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  isMultiFilterOptionChecked,
  toggleMultiFilterValue,
} from "@/lib/captain/core/multi-filter-shared";
import { CAPTAIN_TOOLBAR_MENU_TRIGGER_CLASS } from "@/lib/captain/core/toolbar-ui-shared";
import { cn } from "@/lib/utils";

function multiFilterChromeLabels(
  messages: ReturnType<typeof useMessages>,
  locale: string,
): { all: string; clear: string } {
  const filters = (
    messages as { common?: { filters?: { all?: string; clear?: string } } }
  ).common?.filters;
  const isDe = locale === "de" || locale.startsWith("de-");
  return {
    all: filters?.all?.trim() || (isDe ? "Alle" : "All"),
    clear: filters?.clear?.trim() || (isDe ? "Zurücksetzen" : "Clear"),
  };
}

export type MultiFilterOption = {
  value: string;
  label: string;
  count?: number;
  leading?: ReactNode;
};

type MultiFilterPopoverProps = {
  ariaLabel: string;
  triggerLabel: string;
  options: MultiFilterOption[];
  selected: string[];
  onChange: (selected: string[]) => void;
  className?: string;
};

export function MultiFilterPopover({
  ariaLabel,
  triggerLabel,
  options,
  selected,
  onChange,
  className,
}: MultiFilterPopoverProps) {
  const locale = useLocale();
  const messages = useMessages();
  const labels = multiFilterChromeLabels(messages, locale);
  const allValues = options.map((option) => option.value);

  function toggle(value: string) {
    onChange(toggleMultiFilterValue(selected, value, allValues));
  }

  return (
    <Popover>
      <PopoverTrigger
        className={cn(
          CAPTAIN_TOOLBAR_MENU_TRIGGER_CLASS,
          "min-w-[10rem] max-w-full justify-between gap-2",
          selected.length > 0 &&
            "border-[var(--captain-gold)]/30 text-foreground",
          className,
        )}
        aria-label={ariaLabel}
      >
        <span className="min-w-0 truncate text-left">{triggerLabel}</span>
        <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[min(18rem,calc(100vw-2rem))] rounded-xl border-border/70 bg-card/95 p-0 shadow-lg"
      >
        <div className="flex items-center justify-between border-b border-border/60 px-3 py-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className={cn(
              "h-7 px-2 text-xs",
              selected.length === 0
                ? "font-medium text-foreground"
                : "text-muted-foreground",
            )}
            onClick={() => onChange([])}
            aria-pressed={selected.length === 0}
          >
            {labels.all}
          </Button>
          {/* Visible once any option is checked — clears filter back to All. */}
          {selected.length > 0 ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs text-muted-foreground"
              onClick={() => onChange([])}
            >
              {labels.clear}
            </Button>
          ) : null}
        </div>
        <fieldset className="max-h-64 overflow-y-auto border-0 p-1">
          <legend className="sr-only">{ariaLabel}</legend>
          {options.map((option) => {
            const checked = isMultiFilterOptionChecked(selected, option.value);
            return (
              <label
                key={option.value}
                className={cn(
                  "flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors",
                  "hover:bg-muted/50 has-focus-visible:outline-none has-focus-visible:ring-2 has-focus-visible:ring-[var(--captain-gold)]/35",
                  checked && "bg-muted/35",
                )}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggle(option.value)}
                  className="sr-only"
                />
                <span
                  className={cn(
                    "flex size-4 shrink-0 items-center justify-center rounded border border-border/80",
                    checked &&
                      "border-[var(--captain-gold)]/45 bg-[var(--captain-gold)]/12 text-[var(--captain-gold)]",
                  )}
                  aria-hidden
                >
                  {checked ? (
                    <Check className="size-3" strokeWidth={2.5} />
                  ) : null}
                </span>
                {option.leading}
                <span className="min-w-0 flex-1 truncate text-left">
                  {option.label}
                </span>
                {option.count != null ? (
                  <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
                    {option.count}
                  </span>
                ) : null}
              </label>
            );
          })}
        </fieldset>
      </PopoverContent>
    </Popover>
  );
}

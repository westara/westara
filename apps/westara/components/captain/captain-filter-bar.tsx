"use client";

import { ChevronDown, ListFilter, Loader2, Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ComponentProps, ReactNode } from "react";

import { Input } from "@/components/ui/input";
import {
  CAPTAIN_SEARCH_INPUT_PROPS,
  CAPTAIN_TOOLBAR_SEARCH_INPUT_CLASS,
} from "@/lib/captain/core/toolbar-ui-shared";
import { cn } from "@/lib/utils";

/**
 * One filter bar for list pages: a quiet search that takes the row, and a
 * labelled "Filters ▾" button beside it. Active filters sit under the bar as
 * chips with ×. Pages pass their own popover; the bar owns the look.
 */
export function CaptainFilterBar({
  search,
  filters,
  className,
}: {
  search: ReactNode;
  /** The page's Filters popover (trigger styled with the class below). */
  filters?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex w-full min-w-0 items-center gap-2", className)}>
      <div className="min-w-0 flex-1">{search}</div>
      {filters}
    </div>
  );
}

type CaptainFilterSearchProps = {
  id: string;
  label: string;
  placeholder: string;
  value: string;
  onValueChange: (value: string) => void;
  clearAria: string;
  /** Spinner in place of the search icon while results load. */
  pending?: boolean;
  /** IME composition handlers and the like, spread onto the input. */
  inputProps?: Omit<
    ComponentProps<typeof Input>,
    "id" | "value" | "onChange" | "placeholder" | "type" | "className"
  >;
};

/** Search field of the bar: icon, input, × to clear. 44px tap height on phones. */
export function CaptainFilterSearch({
  id,
  label,
  placeholder,
  value,
  onValueChange,
  clearAria,
  pending = false,
  inputProps,
}: CaptainFilterSearchProps) {
  const active = value.length > 0;
  return (
    <search className="relative min-w-0" aria-label={label}>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      {pending ? (
        <Loader2
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground/70 motion-reduce:animate-none"
          aria-hidden
        />
      ) : (
        <Search
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground/55"
          aria-hidden
        />
      )}
      <Input
        id={id}
        type="search"
        placeholder={placeholder}
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        className={cn(
          CAPTAIN_TOOLBAR_SEARCH_INPUT_CLASS,
          "h-11 min-h-11 sm:h-10 sm:min-h-10",
          active ? "pr-11 sm:pr-9" : "pr-3",
        )}
        {...CAPTAIN_SEARCH_INPUT_PROPS}
        {...inputProps}
      />
      {active ? (
        <button
          type="button"
          aria-label={clearAria}
          onClick={() => onValueChange("")}
          className="captain-touch absolute right-0.5 top-1/2 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground/70 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--captain-gold)]/40 sm:right-1.5 sm:size-7"
        >
          <X className="size-3.5" aria-hidden />
        </button>
      ) : null}
    </search>
  );
}

/** "Filters ▾" trigger look; gold border and count once anything is on. */
export function captainFiltersTriggerClass(
  activeCount: number,
  options?: { split?: boolean },
): string {
  const isSplitActive = Boolean(options?.split && activeCount > 0);
  return cn(
    "captain-touch inline-flex h-11 min-h-11 shrink-0 items-center gap-2 text-sm font-medium transition-colors sm:h-10 sm:min-h-10",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40",
    isSplitActive
      ? "rounded-l-full rounded-r-none border-0 bg-transparent pl-3.5 pr-2.5 text-[var(--captain-gold)] hover:bg-[var(--captain-gold)]/12 focus-visible:ring-inset"
      : activeCount > 0
        ? "rounded-full border border-[var(--captain-gold)]/40 bg-[var(--captain-gold)]/8 px-3.5 text-[var(--captain-gold)] hover:bg-[var(--captain-gold)]/12"
        : "rounded-full border border-border/60 bg-muted/25 px-3.5 text-foreground/85 hover:bg-muted/40 hover:text-foreground",
  );
}

/**
 * Split-pill wrapper for a "Filters ▾" trigger + 1-click "×" clear button.
 * Renders only the trigger when inactive or when `onClear` is omitted.
 */
export function CaptainFiltersSplitPill({
  activeCount,
  onClear,
  clearAria,
  children,
}: {
  activeCount: number;
  onClear?: () => void;
  clearAria?: string;
  children: ReactNode;
}) {
  const t = useTranslations("common.filters");
  if (activeCount <= 0 || onClear == null) return <>{children}</>;
  const label = clearAria ?? t("clear");
  return (
    <div
      className="inline-flex shrink-0 items-center overflow-hidden rounded-full border border-[var(--captain-gold)]/40 bg-[var(--captain-gold)]/8 text-[var(--captain-gold)]"
      data-testid="captain-filters-split-pill"
    >
      {children}
      <span
        aria-hidden
        className="h-4 w-px shrink-0 bg-[var(--captain-gold)]/25"
      />
      <button
        type="button"
        aria-label={label}
        title={label}
        data-testid="captain-filters-clear-button"
        onClick={(event) => {
          event.stopPropagation();
          onClear();
        }}
        className="captain-touch inline-flex h-11 min-h-11 w-9 shrink-0 items-center justify-center text-[var(--captain-gold)]/80 transition-colors hover:bg-[var(--captain-gold)]/12 hover:text-[var(--captain-gold)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--captain-gold)]/40 sm:h-10 sm:min-h-10 sm:w-8"
      >
        <X className="size-3.5" aria-hidden />
      </button>
    </div>
  );
}

/** Inside of the trigger: icon, "Filters" (hidden on phones), count, chevron. */
export function CaptainFiltersTriggerLabel({
  activeCount,
  expanded = false,
}: {
  activeCount: number;
  /** For inline panels: the chevron turns while the panel is open. */
  expanded?: boolean;
}) {
  const t = useTranslations("common.filters");
  return (
    <>
      <ListFilter className="size-4 shrink-0" aria-hidden />
      <span className="sr-only sm:not-sr-only">{t("bar")}</span>
      {activeCount > 0 ? (
        <span className="tabular-nums" aria-hidden>
          <span className="hidden sm:inline">· </span>
          {activeCount}
        </span>
      ) : null}
      <ChevronDown
        className={cn(
          "size-3.5 shrink-0 opacity-70 transition-transform duration-200 ease-out motion-reduce:transition-none",
          expanded && "rotate-180",
        )}
        aria-hidden
      />
    </>
  );
}

/** Accessible name for the trigger, with the count when filters are on. */
export function useCaptainFiltersTriggerAria(activeCount: number): string {
  const t = useTranslations("common.filters");
  return activeCount > 0
    ? t("barActiveAria", { count: activeCount })
    : t("bar");
}

export type CaptainActiveFilter = {
  key: string;
  label: string;
  onRemove: () => void;
};

/** Chips for what is on, each with ×; "Clear all" from two on. Nothing when empty. */
export function CaptainActiveFilterChips({
  filters,
  onClearAll,
}: {
  filters: CaptainActiveFilter[];
  onClearAll: () => void;
}) {
  const t = useTranslations("common.filters");
  if (filters.length === 0) return null;
  return (
    <ul
      className="flex list-none flex-wrap items-center gap-1.5 p-0"
      data-testid="captain-active-filters"
    >
      {filters.map((filter) => (
        <li key={filter.key}>
          <button
            type="button"
            className="captain-touch inline-flex h-8 min-h-8 max-w-full items-center gap-1.5 rounded-full border border-[var(--captain-gold)]/35 bg-[var(--captain-gold)]/8 pl-3 pr-2 captain-type-meta text-foreground transition-colors hover:border-[var(--captain-gold)]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40"
            aria-label={t("removeAria", { label: filter.label })}
            onClick={filter.onRemove}
          >
            <span className="truncate" translate="no">
              {filter.label}
            </span>
            <X className="size-3 shrink-0 text-muted-foreground" aria-hidden />
          </button>
        </li>
      ))}
      {filters.length > 1 ? (
        <li>
          <button
            type="button"
            className="captain-touch inline-flex h-8 min-h-8 items-center px-1.5 captain-type-meta text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            onClick={onClearAll}
          >
            {t("clearAll")}
          </button>
        </li>
      ) : null}
    </ul>
  );
}

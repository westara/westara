"use client";

import { X } from "lucide-react";
import type { ReactNode } from "react";
import {
  CaptainFiltersTriggerLabel,
  captainFiltersTriggerClass,
  useCaptainFiltersTriggerAria,
} from "@/components/captain/captain-filter-bar";

import { useCaptainFiltersExpanded } from "@/components/captain/use-captain-strip-expanded";
import { Button } from "@/components/ui/button";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useLogbookCopy } from "@/hooks/use-logbook-copy";
import { CAPTAIN_TOOLBAR_GHOST_BUTTON_CLASS } from "@/lib/captain/core/toolbar-ui-shared";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "logbook-filters-expanded";

function FilterSection({
  label,
  children,
  row = false,
}: {
  label: string;
  children: ReactNode;
  row?: boolean;
}) {
  return (
    <div className="space-y-2">
      <p className="captain-type-label text-muted-foreground">{label}</p>
      <div
        className={cn(
          row && "flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center",
        )}
      >
        {children}
      </div>
    </div>
  );
}

export type LogbookFilterSummary = {
  totalCount: number;
  accountLabel?: string;
  yearLabel?: string;
  typeLabel?: string;
  query?: string;
};

export function hasLogbookScopeFilters(summary: LogbookFilterSummary): boolean {
  return Boolean(
    summary.accountLabel ||
      summary.yearLabel ||
      summary.typeLabel ||
      summary.query,
  );
}

export function buildLogbookFilterSummaryParts(
  summary: LogbookFilterSummary,
): string[] {
  const parts: string[] = [];
  if (summary.accountLabel) parts.push(summary.accountLabel);
  if (summary.yearLabel) parts.push(summary.yearLabel);
  if (summary.typeLabel) {
    parts.push(summary.typeLabel);
  }
  if (summary.query) parts.push(`“${summary.query}”`);
  return parts;
}

export function useLogbookFiltersExpanded(hasPanelFiltersOnLoad: boolean) {
  return useCaptainFiltersExpanded(STORAGE_KEY, hasPanelFiltersOnLoad);
}

type LogbookFiltersToggleProps = {
  expanded: boolean;
  onToggle: () => void;
  panelActiveCount: number;
  onClearPanelFilters?: () => void;
};

export function LogbookFiltersToggle({
  expanded,
  onToggle,
  panelActiveCount,
  onClearPanelFilters,
}: LogbookFiltersToggleProps) {
  const logbookCopy = useLogbookCopy();
  const hasPanelFilters = panelActiveCount > 0;
  const showClear = hasPanelFilters && onClearPanelFilters != null;

  const triggerAria = useCaptainFiltersTriggerAria(panelActiveCount);

  // Same "Filters ▾" button as every list page; × beside it clears the panel.
  return (
    <div className="inline-flex shrink-0 items-center gap-1">
      <button
        type="button"
        aria-expanded={expanded}
        aria-label={triggerAria}
        onClick={onToggle}
        className={captainFiltersTriggerClass(panelActiveCount)}
      >
        <CaptainFiltersTriggerLabel
          activeCount={panelActiveCount}
          expanded={expanded}
        />
      </button>
      {showClear ? (
        <button
          type="button"
          aria-label={logbookCopy.filters.clearSelectionAria}
          onClick={(event) => {
            event.stopPropagation();
            onClearPanelFilters();
          }}
          className="captain-touch inline-flex size-11 items-center justify-center rounded-md text-muted-foreground/70 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40 sm:size-10"
        >
          <X className="size-3.5" aria-hidden />
        </button>
      ) : null}
    </div>
  );
}

type LogbookFiltersPanelProps = {
  expanded: boolean;
  children: ReactNode;
};

export function LogbookFiltersPanel({
  expanded,
  children,
}: LogbookFiltersPanelProps) {
  return (
    <div
      className={cn(
        "grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none",
        expanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
      )}
    >
      <div className="overflow-hidden">
        <div className="space-y-4 rounded-xl border border-border/70 bg-card/40 px-3 py-3">
          {children}
        </div>
      </div>
    </div>
  );
}

type LogbookFilterSummaryLineProps = {
  summary: LogbookFilterSummary;
};

export function LogbookFilterSummaryLine({
  summary,
}: LogbookFilterSummaryLineProps) {
  const logbookCopy = useLogbookCopy();
  const formatLocale = useFormatLocale();
  if (!hasLogbookScopeFilters(summary)) return null;

  const scopeParts = buildLogbookFilterSummaryParts(summary);
  const parts =
    summary.totalCount > 0
      ? [
          logbookCopy.filters.matchingCount(summary.totalCount, formatLocale),
          ...scopeParts,
        ]
      : scopeParts;

  return (
    <p className="captain-type-meta text-muted-foreground">
      {parts.join(" · ")}
    </p>
  );
}

/** @deprecated Use useLogbookFiltersExpanded + toolbar primitives */
export function LogbookFilterCollapsible({
  summary,
  panelActiveCount,
  hasActiveFilters,
  hasPanelFiltersOnLoad,
  onClearFilters,
  children,
}: {
  summary: LogbookFilterSummary;
  panelActiveCount: number;
  hasActiveFilters: boolean;
  hasPanelFiltersOnLoad: boolean;
  onClearFilters?: () => void;
  children: ReactNode;
}) {
  const { expanded, toggleExpanded } = useLogbookFiltersExpanded(
    hasPanelFiltersOnLoad,
  );

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <LogbookFiltersToggle
          expanded={expanded}
          onToggle={toggleExpanded}
          panelActiveCount={panelActiveCount}
          onClearPanelFilters={onClearFilters}
        />
        {hasActiveFilters && onClearFilters ? (
          <Button
            type="button"
            variant="ghost"
            className={CAPTAIN_TOOLBAR_GHOST_BUTTON_CLASS}
            onClick={onClearFilters}
          >
            Clear filters
          </Button>
        ) : null}
      </div>
      <LogbookFilterSummaryLine summary={summary} />
      <LogbookFiltersPanel expanded={expanded}>{children}</LogbookFiltersPanel>
    </div>
  );
}

export { FilterSection };

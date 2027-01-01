"use client";

import { ChevronDown } from "lucide-react";
import { type ReactNode, useId } from "react";

import { useCaptainStripExpanded } from "@/components/captain/use-captain-strip-expanded";
import { cn } from "@/lib/utils";

type ReportsKpiStripProps = {
  storageKey: string;
  summary: ReactNode;
  children?: ReactNode;
  ariaLabel: string;
  className?: string;
};

export function ReportsKpiStrip({
  storageKey,
  summary,
  children,
  ariaLabel,
  className,
}: ReportsKpiStripProps) {
  const detailsId = useId();
  const expandable = children != null;
  const { expanded, toggleExpanded } = useCaptainStripExpanded(storageKey);

  return (
    <div className={cn("fleet-kpi-strip", className)}>
      <div className="captain-kpi-card overflow-hidden border-card-line/60 p-0">
        <button
          type="button"
          className={cn(
            "flex w-full items-center gap-3 px-4 py-3 text-left transition-colors sm:gap-4 sm:px-6 sm:py-4",
            expandable &&
              "hover:bg-[var(--foreground-3)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--captain-gold)]/30",
            !expandable && "cursor-default",
          )}
          aria-expanded={expandable ? expanded : undefined}
          aria-controls={expandable ? detailsId : undefined}
          aria-label={ariaLabel}
          onClick={expandable ? toggleExpanded : undefined}
          disabled={!expandable}
        >
          <div className="min-w-0 flex-1 overflow-hidden">{summary}</div>
          {expandable ? (
            <ChevronDown
              className={cn(
                "size-4 shrink-0 text-muted-foreground transition-transform duration-200 ease-out motion-reduce:transition-none",
                expanded && "rotate-180",
              )}
              aria-hidden
            />
          ) : null}
        </button>

        {expandable ? (
          <div
            id={detailsId}
            className={cn(
              "grid border-t border-border/30 transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none",
              expanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
            )}
          >
            <div className="overflow-hidden">
              <div className="px-4 py-3 sm:px-6 sm:py-5">{children}</div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

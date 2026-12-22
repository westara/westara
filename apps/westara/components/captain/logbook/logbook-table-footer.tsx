"use client";

import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useLogbookCopy } from "@/hooks/use-logbook-copy";
import { CAPTAIN_TOOLBAR_MENU_TRIGGER_CLASS } from "@/lib/captain/core/toolbar-ui-shared";
import { cn } from "@/lib/utils";

type LogbookTableFooterProps = {
  rangeStart: number;
  rangeEnd: number;
  totalCount: number;
  pageIndex: number;
  pageCount: number;
  pageSize: number;
  pageSizeOptions: readonly number[];
  loading?: boolean;
  onPageSizeChange: (pageSize: number) => void;
  onFirst: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onLast: () => void;
};

export function LogbookTableFooter({
  rangeStart,
  rangeEnd,
  totalCount,
  pageIndex,
  pageCount,
  pageSize,
  pageSizeOptions,
  loading = false,
  onPageSizeChange,
  onFirst,
  onPrevious,
  onNext,
  onLast,
}: LogbookTableFooterProps) {
  const logbookCopy = useLogbookCopy();
  const formatLocale = useFormatLocale();
  const safePageIndex = Math.min(pageIndex, Math.max(0, pageCount - 1));
  const onFirstPage = safePageIndex === 0;
  const onLastPage = safePageIndex >= pageCount - 1;

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-border/60 pt-3">
      <p className="captain-type-meta text-muted-foreground">
        {logbookCopy.pagination.showing(
          rangeStart,
          rangeEnd,
          totalCount,
          formatLocale,
        )}
      </p>

      <label className="flex items-center gap-2 captain-type-meta text-muted-foreground">
        <span className="hidden sm:inline">{logbookCopy.pagination.rows}</span>
        <select
          value={pageSize}
          onChange={(e) => onPageSizeChange(Number(e.target.value))}
          className={cn(
            CAPTAIN_TOOLBAR_MENU_TRIGGER_CLASS,
            "captain-touch h-11 min-h-11 w-auto min-w-[5.5rem] shrink-0 px-2.5 sm:h-9 sm:min-h-9",
          )}
          aria-label={logbookCopy.pagination.rowsPerPageAria}
        >
          {pageSizeOptions.map((size) => (
            <option key={size} value={size}>
              {size}
            </option>
          ))}
        </select>
      </label>

      {pageCount > 1 ? (
        <nav
          aria-label={logbookCopy.pagination.navAria}
          className="flex items-center gap-1"
        >
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            className="captain-touch size-11 sm:size-8"
            disabled={onFirstPage || loading}
            onClick={onFirst}
            aria-label={logbookCopy.pagination.firstPage}
          >
            <ChevronsLeft className="size-4" aria-hidden />
          </Button>
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            className="captain-touch size-11 sm:size-8"
            disabled={onFirstPage || loading}
            onClick={onPrevious}
            aria-label={logbookCopy.pagination.previousPage}
          >
            <ChevronLeft className="size-4" aria-hidden />
          </Button>
          <span
            className="min-w-[4.5rem] px-1 text-center font-mono captain-type-meta tabular-nums text-muted-foreground"
            aria-live="polite"
            aria-atomic="true"
          >
            {safePageIndex + 1} / {pageCount}
          </span>
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            className="captain-touch size-11 sm:size-8"
            disabled={onLastPage || loading}
            onClick={onNext}
            aria-label={logbookCopy.pagination.nextPage}
          >
            <ChevronRight className="size-4" aria-hidden />
          </Button>
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            className="captain-touch size-11 sm:size-8"
            disabled={onLastPage || loading}
            onClick={onLast}
            aria-label={logbookCopy.pagination.lastPage}
          >
            <ChevronsRight className="size-4" aria-hidden />
          </Button>
        </nav>
      ) : null}
    </div>
  );
}

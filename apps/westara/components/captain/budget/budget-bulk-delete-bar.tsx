"use client";

import { ArrowRightLeft, Trash2 } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import type { BudgetBulkT } from "@/lib/captain/budget/budget-bulk-delete-copy-shared";
import { cn } from "@/lib/utils";

export type BudgetBulkDeleteBarProps = {
  t: BudgetBulkT;
  selectedCount: number;
  /** Formatted signed sum of the selection (empty when nothing is selected). */
  sumText: string;
  /** Rows the filters let through, loaded so far. */
  matchingCount: number;
  /** Rows on the page the table shows. */
  pageCount: number;
  /** Every loaded matching row is selected. */
  allSelected: boolean;
  /** Every row on the shown page is selected. */
  pageSelected: boolean;
  /** More matching bookings exist than are loaded (past the list cap). */
  hasMore: boolean;
  loadingAll: boolean;
  loadAllFailed: boolean;
  /** Date range inputs. */
  rangeSlot?: ReactNode;
  onSelectAllMatching: () => void;
  onLoadAll: () => void;
  onCancelLoad: () => void;
  onClear: () => void;
  onDelete: () => void;
  /** Bulk "Konto ändern"; the bar hides the action when not given. */
  onMove?: () => void;
  /** More bookings are selected than one move may take. */
  moveTooMany?: boolean;
  /** "Set category", first because it is the most common reason to select. */
  categorySlot?: ReactNode;
  /** Why the category can't be set for this selection. */
  categoryNote?: string | null;
  onDone: () => void;
};

/**
 * Select-mode toolbar above the bookings table. The count line is a polite
 * live region so keyboard and screen-reader users hear every change.
 */
export function BudgetBulkDeleteBar({
  t,
  selectedCount,
  sumText,
  matchingCount,
  pageCount,
  allSelected,
  pageSelected,
  hasMore,
  loadingAll,
  loadAllFailed,
  rangeSlot,
  onSelectAllMatching,
  onLoadAll,
  onCancelLoad,
  onClear,
  onDelete,
  onMove,
  moveTooMany = false,
  categorySlot = null,
  categoryNote = null,
  onDone,
}: BudgetBulkDeleteBarProps) {
  const offerSelectAll =
    !hasMore && pageSelected && !allSelected && matchingCount > pageCount;
  const offerLoadAll = hasMore && !loadingAll && selectedCount > 0;

  return (
    <section
      aria-label={t("barRegionAria")}
      className="space-y-2 rounded-lg border border-border/70 bg-card/40 px-3 py-2"
      data-budget-bulk-bar
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p
          className="min-w-60 flex-1 captain-type-meta font-mono tabular-nums text-muted-foreground"
          aria-live="polite"
          aria-atomic="true"
          data-testid="budget-bulk-count"
        >
          {selectedCount === 0
            ? t("nothingSelected")
            : t("selectedSummary", { count: selectedCount, sum: sumText })}
        </p>
        {rangeSlot}
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="ghost"
            disabled={selectedCount === 0}
            onClick={onClear}
          >
            {t("clearSelection")}
          </Button>
          {categorySlot}
          {onMove ? (
            <Button
              type="button"
              variant="outline"
              className="gap-1.5"
              disabled={selectedCount === 0 || loadingAll || moveTooMany}
              aria-describedby={
                moveTooMany ? "budget-bulk-move-too-many" : undefined
              }
              onClick={onMove}
              data-testid="budget-bulk-move-open"
            >
              <ArrowRightLeft className="size-3.5" aria-hidden />
              {t("moveSelected")}
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            className="captain-button-destructive gap-1.5"
            disabled={selectedCount === 0 || loadingAll}
            onClick={onDelete}
            data-testid="budget-bulk-delete-open"
          >
            <Trash2 className="size-3.5" aria-hidden />
            {t("deleteSelected")}
          </Button>
          <Button type="button" variant="ghost" onClick={onDone}>
            {t("done")}
          </Button>
        </div>
      </div>

      <p className="captain-type-meta text-muted-foreground/75">
        {t("rangeHint")}
      </p>

      {categoryNote ? (
        <p
          className="captain-type-meta text-muted-foreground"
          role="status"
          data-testid="budget-bulk-category-note"
        >
          {categoryNote}
        </p>
      ) : null}

      {onMove && moveTooMany ? (
        <p
          id="budget-bulk-move-too-many"
          className="captain-type-meta text-muted-foreground"
          data-testid="budget-bulk-move-too-many"
        >
          {t("moveTooMany")}
        </p>
      ) : null}

      {offerSelectAll ? (
        <p className="flex flex-wrap items-center gap-2 captain-type-meta text-muted-foreground">
          <span>{t("pageSelectedNote", { count: pageCount })}</span>
          <Button
            type="button"
            variant="link"
            size="sm"
            className="h-auto p-0"
            onClick={onSelectAllMatching}
          >
            {t("selectAllMatching", { count: matchingCount })}
          </Button>
        </p>
      ) : null}

      {offerLoadAll ? (
        <p className="flex flex-wrap items-center gap-2 captain-type-meta text-muted-foreground">
          <span>{t("moreNotLoaded", { count: matchingCount })}</span>
          <Button
            type="button"
            variant="link"
            size="sm"
            className="h-auto p-0"
            onClick={onLoadAll}
          >
            {t("loadAllAndSelect")}
          </Button>
        </p>
      ) : null}

      {loadingAll ? (
        <p
          className="flex flex-wrap items-center gap-2 captain-type-meta text-muted-foreground"
          role="status"
        >
          <span>{t("loadingAll", { count: matchingCount })}</span>
          <Button
            type="button"
            variant="link"
            size="sm"
            className="h-auto p-0"
            onClick={onCancelLoad}
          >
            {t("cancelLoad")}
          </Button>
        </p>
      ) : null}

      {allSelected && !hasMore && !loadingAll && matchingCount > pageCount ? (
        <p className={cn("captain-type-meta text-muted-foreground")}>
          {t("allSelectedNote", { count: matchingCount })}
        </p>
      ) : null}

      {loadAllFailed ? (
        <p className="captain-type-meta text-destructive" role="alert">
          {t("loadAllFailed")}
        </p>
      ) : null}
    </section>
  );
}

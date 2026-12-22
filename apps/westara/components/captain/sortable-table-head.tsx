"use client";

import { flexRender, type Header } from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import type { ReactNode } from "react";

import { TableHead } from "@/components/ui/table";
import { cn } from "@/lib/utils";

type SortableTableHeadProps<T> = {
  header: Header<T, unknown>;
  className?: string;
  /** e.g. per-share "/sh" hint on fleet price columns */
  labelSuffix?: ReactNode;
  /** Second header line (Focus: since purchase / vs previous day). */
  stackHint?: ReactNode;
  /** Trailing columns (Focus 6M spark). Focus Momentum is centered. */
  align?: "start" | "center" | "end";
  title?: string;
  /**
   * Interactive chrome (help infotip) beside the sort control.
   * Must stay a sibling of the sort button — never inside header content.
   */
  trailing?: ReactNode;
};

function sortLabel(sorted: false | "asc" | "desc") {
  if (sorted === "asc") return "ascending";
  if (sorted === "desc") return "descending";
  return "none";
}

export function SortableTableHead<T>({
  header,
  className,
  labelSuffix,
  stackHint,
  align = "start",
  title,
  trailing,
}: SortableTableHeadProps<T>) {
  const sorted = header.column.getIsSorted();
  const canSort = header.column.getCanSort();
  const headerContent = flexRender(
    header.column.columnDef.header,
    header.getContext(),
  );
  const Icon =
    sorted === "asc" ? ArrowUp : sorted === "desc" ? ArrowDown : ArrowUpDown;
  const stacked = Boolean(stackHint);

  if (header.isPlaceholder) {
    return <TableHead className={className} />;
  }

  const sortButton = (
    <button
      type="button"
      title={title}
      onClick={canSort ? header.column.getToggleSortingHandler() : undefined}
      className={cn(
        "flex h-full text-left captain-type-label text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        trailing ? "min-w-0 flex-1 pl-2 pr-1" : "w-full px-2",
        stacked && "flex-col justify-center gap-0.5",
        stacked &&
          (align === "end"
            ? "items-end"
            : align === "center"
              ? "items-center"
              : "items-start"),
        !stacked && "items-center whitespace-nowrap",
        !stacked && align === "end" && "justify-end",
        !stacked && align === "center" && "justify-center",
        canSort
          ? "hover:text-foreground"
          : "cursor-default hover:text-muted-foreground",
      )}
    >
      <span className="inline-flex items-baseline gap-0.5">
        <span className="inline-flex items-center gap-1">
          {headerContent}
          {canSort ? <Icon className="size-3 opacity-50" aria-hidden /> : null}
        </span>
        {labelSuffix}
      </span>
      {stackHint ? (
        <span className="captain-type-chrome font-normal normal-case tracking-normal">
          {stackHint}
        </span>
      ) : null}
    </button>
  );

  return (
    <TableHead
      className={cn("h-9 p-0", stacked && "h-12", className)}
      aria-sort={sortLabel(sorted)}
    >
      {trailing ? (
        <div className="flex h-full w-full items-center gap-1">
          {sortButton}
          <span className="inline-flex shrink-0 items-center pr-2">
            {trailing}
          </span>
        </div>
      ) : (
        sortButton
      )}
    </TableHead>
  );
}

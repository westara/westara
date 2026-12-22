"use client";

import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";

import { TableHead } from "@/components/ui/table";
import { cn } from "@/lib/utils";

type TableSortHeadProps = {
  label: string;
  active: boolean;
  desc: boolean;
  onClick: () => void;
  className?: string;
  align?: "left" | "center" | "right";
};

export function TableSortHead({
  label,
  active,
  desc,
  onClick,
  className,
  align = "left",
}: TableSortHeadProps) {
  const Icon = active ? (desc ? ArrowDown : ArrowUp) : ArrowUpDown;

  return (
    <TableHead
      className={cn("h-9 p-0", className)}
      aria-sort={active ? (desc ? "descending" : "ascending") : "none"}
    >
      <button
        type="button"
        onClick={onClick}
        className={cn(
          "group flex h-full w-full items-center whitespace-nowrap px-2 captain-type-label text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background",
          active && "text-foreground",
          align === "right"
            ? "justify-end text-right"
            : align === "center"
              ? "justify-center text-center"
              : "text-left",
        )}
      >
        <span className="inline-flex items-center gap-1">
          {label}
          <Icon
            className={cn(
              "size-3 transition-opacity duration-captain-whisper ease-captain-calm",
              active
                ? "text-foreground opacity-85"
                : "opacity-25 group-hover:opacity-65 group-focus-visible:opacity-65",
            )}
            aria-hidden
          />
        </span>
      </button>
    </TableHead>
  );
}

export function toggleTableSort<T extends string>(
  key: T,
  sortKey: T,
  sortDesc: boolean,
  setSortKey: (key: T) => void,
  setSortDesc: (desc: boolean) => void,
  defaultDescKeys: readonly T[] = [],
) {
  if (sortKey === key) {
    setSortDesc(!sortDesc);
    return;
  }
  setSortKey(key);
  setSortDesc(defaultDescKeys.includes(key));
}

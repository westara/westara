import type { ReactNode } from "react";

import { OpsEmptyState } from "@/components/ops/ops-empty-state";
import { TableCell, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

type OpsTableFrameProps = {
  children: ReactNode;
  className?: string;
};

/**
 * Horizontal scroll wrapper for dense ops tables.
 * Pairs with `.ops-table` styles: sticky first column, shared row height.
 */
export function OpsTableFrame({ children, className }: OpsTableFrameProps) {
  return (
    <div
      className={cn(
        "ops-table-frame overflow-x-auto rounded-lg border border-[var(--ops-border)]",
        className,
      )}
    >
      {children}
    </div>
  );
}

type OpsTableEmptyRowProps = {
  colSpan: number;
  message?: string;
};

/** Full-width empty row for tables inside OpsTableFrame. */
export function OpsTableEmptyRow({
  colSpan,
  message = "Nothing to show.",
}: OpsTableEmptyRowProps) {
  return (
    <TableRow className="hover:bg-transparent">
      <TableCell colSpan={colSpan} className="h-auto py-8">
        <OpsEmptyState
          message={message}
          compact
          className="items-center text-center"
        />
      </TableCell>
    </TableRow>
  );
}

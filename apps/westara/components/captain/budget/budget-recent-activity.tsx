"use client";

import { Pencil } from "lucide-react";
import type { ReactNode } from "react";
import { CaptainInfoTip } from "@/components/captain/captain-info-tip";
import {
  MobileListCard,
  MobileStat,
} from "@/components/captain/mobile-list-card";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import type { BudgetActivityRow } from "@/lib/captain/budget/budget-shared";
import {
  BUDGET_MOBILE_LIST_CLASS,
  BUDGET_PANEL_CLASS,
  BUDGET_ROW_BASE_CLASS,
  BUDGET_TABLE_SHELL_CLASS,
} from "@/lib/captain/budget/budget-ui-shared";

import { cn } from "@/lib/utils";

type BudgetRecentActivityProps = {
  rows: BudgetActivityRow[];
  onEdit: (id: string) => void;
  description?: string;
  emptyMessage?: string;
  headerAction?: ReactNode;
};

function varianceClass(value: number) {
  if (value === 0) return "text-muted-foreground";
  return value > 0
    ? "text-[var(--captain-crimson)]"
    : "text-[var(--captain-gold)]";
}

export function BudgetRecentActivity({
  rows,
  onEdit,
  description,
  emptyMessage,
  headerAction,
}: BudgetRecentActivityProps) {
  const budgetCopy = useBudgetCopy();
  const { money, signed, flowActual } = useFormatBaseMoney();
  const { categoryLabel } = budgetCopy;
  const table = budgetCopy.recentActivityTable;
  const resolvedDescription = description ?? budgetCopy.recentActivityHint;
  const resolvedEmptyMessage = emptyMessage ?? budgetCopy.recentActivityEmpty;

  return (
    <section className={BUDGET_PANEL_CLASS}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <p className="bridge-section-label">{budgetCopy.recentActivity}</p>
          <CaptainInfoTip
            text={resolvedDescription}
            ariaLabel={budgetCopy.recentActivityHintAria}
          />
        </div>
        {headerAction}
      </div>

      {rows.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">
          {resolvedEmptyMessage}
        </p>
      ) : (
        <>
          <ul className={BUDGET_MOBILE_LIST_CLASS} aria-label={table.listAria}>
            {rows.map((row) => (
              <li key={row.id}>
                <MobileListCard
                  className="fleet-mobile-card--calm"
                  onClick={() => onEdit(row.id)}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium">
                        {categoryLabel(row.category)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {row.periodLabel}
                      </p>
                    </div>
                    <Pencil
                      className="size-3.5 shrink-0 text-muted-foreground/60"
                      aria-hidden
                    />
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2 border-t border-border/50 pt-3">
                    <MobileStat
                      label={table.planned}
                      value={money(row.planned)}
                    />
                    <MobileStat
                      label={table.actual}
                      value={flowActual(row.actual, row.flow)}
                      valueClassName={
                        row.flow === "income"
                          ? "text-[var(--captain-gold)]"
                          : undefined
                      }
                      align="right"
                    />
                    <MobileStat
                      label={table.variance}
                      value={signed(row.variance)}
                      valueClassName={varianceClass(row.variance)}
                      align="right"
                    />
                  </div>
                </MobileListCard>
              </li>
            ))}
          </ul>

          <div className={BUDGET_TABLE_SHELL_CLASS}>
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>{table.period}</TableHead>
                  <TableHead>{table.category}</TableHead>
                  <TableHead className="text-right">{table.planned}</TableHead>
                  <TableHead className="text-right">{table.actual}</TableHead>
                  <TableHead className="text-right">{table.variance}</TableHead>
                  <TableHead className="w-12" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow
                    key={row.id}
                    className={cn(
                      BUDGET_ROW_BASE_CLASS,
                      "cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/35",
                    )}
                    tabIndex={0}
                    aria-label={table.editAria(
                      categoryLabel(row.category),
                      row.periodLabel,
                    )}
                    onClick={() => onEdit(row.id)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        onEdit(row.id);
                      }
                    }}
                  >
                    <TableCell className="text-sm text-muted-foreground">
                      {row.periodLabel}
                    </TableCell>
                    <TableCell className="max-w-[12rem] font-medium">
                      <span className="line-clamp-2">
                        {categoryLabel(row.category)}
                      </span>
                    </TableCell>
                    <TableCell className="text-right font-mono text-sm tabular-nums text-muted-foreground">
                      <FormattedAmount text={money(row.planned)} />
                    </TableCell>
                    <TableCell
                      className={cn(
                        "text-right font-mono text-sm tabular-nums",
                        row.flow === "income" && "text-[var(--captain-gold)]",
                      )}
                    >
                      <FormattedAmount
                        text={flowActual(row.actual, row.flow)}
                      />
                    </TableCell>
                    <TableCell
                      className={cn(
                        "text-right font-mono text-sm font-medium tabular-nums",
                        varianceClass(row.variance),
                      )}
                    >
                      <FormattedAmount text={signed(row.variance)} />
                    </TableCell>
                    <TableCell className="w-12 text-right text-muted-foreground/60">
                      <Pencil className="inline size-3.5" aria-hidden />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </section>
  );
}

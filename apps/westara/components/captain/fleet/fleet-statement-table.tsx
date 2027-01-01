"use client";

import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  type SortingState,
} from "@tanstack/react-table";
import { Pencil, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import type {
  StatementReportMode,
  StatementSheetTab,
} from "@/components/captain/fleet/statement-sheet";
import { SortableTableHead } from "@/components/captain/sortable-table-head";
import { Button } from "@/components/ui/button";
import {
  FormattedAmount,
  FormattedDate,
  FormattedNumericText,
} from "@/components/ui/formatted-amount";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useCaptainReactTable } from "@/hooks/use-captain-react-table";
import { useFleetCopy } from "@/hooks/use-fleet-copy";
import { useFormatLocale } from "@/hooks/use-format-locale";
import {
  formatDate,
  formatMoney,
  formatSignedMoney,
  formatSignedPct,
} from "@/lib/captain/core/formatters";
import { fleetPnlClass } from "@/lib/captain/fleet/fleet-shared";
import {
  FLEET_EMPTY_CALM_CLASS,
  FLEET_MOBILE_ITEM_CLASS,
  FLEET_ROW_BASE_CLASS,
  FLEET_TABLE_SHELL_CLASS,
} from "@/lib/captain/fleet/fleet-ui-shared";
import {
  type StatementLine,
  statementBaseTotals,
  statementValueChange,
} from "@/lib/captain/statements/statement-shared";
import { cn } from "@/lib/utils";

type FleetStatementTableProps = {
  lines: StatementLine[];
  /** True when the book itself has no Endwert lines, not merely this filter. */
  bookEmpty?: boolean;
  baseCurrency: string;
  hideDepot?: boolean;
  footerLabel?: string;
  showAddButton?: boolean;
  onEdit: (
    line: StatementLine,
    tab?: StatementSheetTab,
    reportMode?: StatementReportMode,
  ) => void;
  onAdd?: () => void;
};

export function FleetStatementTable({
  lines,
  bookEmpty = false,
  baseCurrency,
  hideDepot = false,
  footerLabel,
  showAddButton = false,
  onEdit,
  onAdd,
}: FleetStatementTableProps) {
  const fleetCopy = useFleetCopy();
  const t = useTranslations("fleet");
  const formatLocale = useFormatLocale();
  const [sorting, setSorting] = useState<SortingState>([
    { id: "value", desc: true },
  ]);

  const lineAmount = (line: StatementLine) =>
    line.valueBase != null
      ? formatMoney(line.valueBase, baseCurrency, true, formatLocale)
      : formatMoney(line.valueNative, line.currency, true, formatLocale);

  const columns = useMemo<ColumnDef<StatementLine>[]>(() => {
    const money = (line: StatementLine) =>
      line.valueBase != null
        ? formatMoney(line.valueBase, baseCurrency, true, formatLocale)
        : formatMoney(line.valueNative, line.currency, true, formatLocale);
    const name: ColumnDef<StatementLine> = {
      id: "name",
      accessorKey: "name",
      header: t("statement.name"),
      cell: ({ row }) => (
        <span className="block min-w-0 max-w-[16rem]">
          <span className="block truncate font-medium">
            {row.original.name}
          </span>
          {row.original.kennung ? (
            <span className="captain-type-meta block truncate text-muted-foreground">
              {row.original.kennung}
            </span>
          ) : null}
        </span>
      ),
    };
    const depot: ColumnDef<StatementLine> = {
      id: "depot",
      accessorKey: "accountName",
      header: t("statement.depot"),
      cell: ({ row }) => (
        <span className="block max-w-[12rem] truncate text-muted-foreground">
          {row.original.accountName}
        </span>
      ),
    };
    const stand: ColumnDef<StatementLine> = {
      id: "stand",
      accessorKey: "asOf",
      header: t("statement.stand"),
      cell: ({ row }) => (
        <span className="block">
          <span className="font-mono text-sm tabular-nums text-muted-foreground">
            <FormattedDate text={formatDate(row.original.asOf, formatLocale)} />
          </span>
          {row.original.stale ? (
            <span className="captain-type-meta block text-muted-foreground">
              {t("statement.stale")}
            </span>
          ) : row.original.marks.length > 1 ? (
            <span className="captain-type-meta block text-muted-foreground">
              {t("statement.reportsCount", {
                count: row.original.marks.length,
              })}
            </span>
          ) : null}
        </span>
      ),
    };
    const value: ColumnDef<StatementLine> = {
      id: "value",
      accessorFn: (row) => row.valueBase,
      header: t("statement.value"),
      cell: ({ row }) => (
        <span className="font-mono text-sm tabular-nums">
          <FormattedAmount text={money(row.original)} />
        </span>
      ),
    };
    const change: ColumnDef<StatementLine> = {
      id: "change",
      accessorFn: (row) =>
        statementValueChange(row.valueBase, row.previousValueBase)?.amount ??
        null,
      header: t("statement.sinceLast"),
      cell: ({ row }) => {
        const delta = statementValueChange(
          row.original.valueBase,
          row.original.previousValueBase,
        );
        if (!delta) {
          return <span className="text-muted-foreground">—</span>;
        }
        const text =
          delta.pct == null
            ? formatSignedMoney(delta.amount, baseCurrency, formatLocale)
            : `${formatSignedMoney(delta.amount, baseCurrency, formatLocale)} (${formatSignedPct(delta.pct, formatLocale)})`;
        return (
          <span
            className={cn(
              "font-mono text-sm tabular-nums",
              fleetPnlClass(delta.amount),
            )}
          >
            <FormattedNumericText text={text} />
          </span>
        );
      },
    };
    const actions: ColumnDef<StatementLine> = {
      id: "actions",
      enableSorting: false,
      header: () => <span className="sr-only">{t("statement.details")}</span>,
      cell: ({ row }) => (
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            data-testid="fleet-statement-add-report"
            className="captain-focus-ring inline-flex h-8 items-center gap-1 rounded-full border border-border/70 px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:border-border hover:bg-muted/50 hover:text-foreground"
            onClick={(event) => {
              event.stopPropagation();
              onEdit(row.original, "reports", "new");
            }}
          >
            <Plus className="size-3.5" aria-hidden />
            <span>{t("statement.reportAction")}</span>
          </button>
          <button
            type="button"
            data-testid="fleet-statement-edit-details"
            aria-label={t("statement.editDetails")}
            title={t("statement.editDetails")}
            className="captain-focus-ring inline-flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
            onClick={(event) => {
              event.stopPropagation();
              onEdit(row.original, "details");
            }}
          >
            <Pencil className="size-3.5" aria-hidden />
          </button>
        </div>
      ),
    };
    return hideDepot
      ? [name, stand, value, change, actions]
      : [name, depot, stand, value, change, actions];
  }, [baseCurrency, formatLocale, hideDepot, onEdit, t]);

  const table = useCaptainReactTable({
    data: lines,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  if (lines.length === 0) {
    if (!bookEmpty) {
      return (
        <p className={cn(FLEET_EMPTY_CALM_CLASS, "py-10")}>
          {fleetCopy.filteredEmptyTitle}
        </p>
      );
    }
    return (
      <div
        className={cn(
          FLEET_EMPTY_CALM_CLASS,
          "flex flex-col items-center gap-3 py-10",
        )}
      >
        <p>{t("statement.empty")}</p>
        {onAdd ? (
          <Button
            type="button"
            variant="gold"
            className="h-11 captain-touch md:h-10"
            onClick={onAdd}
          >
            {t("statement.menu")}
          </Button>
        ) : null}
      </div>
    );
  }

  const total = statementBaseTotals(lines).complete;

  return (
    <>
      <ul className="fleet-mobile-tile-list flex flex-col gap-2 md:hidden">
        {lines.map((line) => {
          const delta = statementValueChange(
            line.valueBase,
            line.previousValueBase,
          );
          return (
            <li key={line.id}>
              <div className={FLEET_MOBILE_ITEM_CLASS}>
                <button
                  type="button"
                  className="w-full text-left"
                  onClick={() => onEdit(line, "reports", "browse")}
                >
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 truncate text-base font-semibold">
                      {line.name}
                    </span>
                    <span className="shrink-0 font-mono text-base tabular-nums">
                      <FormattedAmount text={lineAmount(line)} />
                    </span>
                  </span>
                  <span className="captain-type-meta mt-1 block text-muted-foreground">
                    {hideDepot ? null : `${line.accountName} · `}
                    <FormattedDate text={formatDate(line.asOf, formatLocale)} />
                    {line.stale ? ` · ${t("statement.stale")}` : ""}
                  </span>
                  {delta ? (
                    <span
                      className={cn(
                        "captain-type-meta mt-1 block font-mono tabular-nums",
                        fleetPnlClass(delta.amount),
                      )}
                    >
                      <FormattedNumericText
                        text={formatSignedMoney(
                          delta.amount,
                          baseCurrency,
                          formatLocale,
                        )}
                      />
                    </span>
                  ) : null}
                </button>
                <div className="mt-2 flex items-center gap-2 border-t border-border/50 pt-2">
                  <button
                    type="button"
                    className="captain-focus-ring inline-flex min-h-11 flex-1 items-center justify-center gap-1 rounded-full border border-border/70 px-3 text-sm font-medium text-foreground hover:bg-muted/40"
                    onClick={() => onEdit(line, "reports", "new")}
                  >
                    <Plus className="size-4" aria-hidden />
                    <span>{t("statement.addReport")}</span>
                  </button>
                  <button
                    type="button"
                    className="captain-focus-ring inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-3 text-sm font-medium text-muted-foreground hover:bg-muted/40 hover:text-foreground"
                    onClick={() => onEdit(line, "details")}
                  >
                    <Pencil className="size-4" aria-hidden />
                    <span>{t("statement.details")}</span>
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      <div
        className={FLEET_TABLE_SHELL_CLASS}
        data-testid="fleet-statement-table"
      >
        <Table className="min-w-[720px]">
          <TableHeader className="sticky top-0 z-10 bg-[var(--fleet-surface)]/95 backdrop-blur-sm">
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow
                key={headerGroup.id}
                className="border-border/80 hover:bg-transparent"
              >
                {headerGroup.headers.map((header) =>
                  header.column.id === "actions" ? (
                    <TableHead key={header.id} className="w-[1%]" />
                  ) : (
                    <SortableTableHead key={header.id} header={header} />
                  ),
                )}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.map((row) => (
              <TableRow
                key={row.id}
                tabIndex={0}
                data-testid="fleet-statement-row"
                className={FLEET_ROW_BASE_CLASS}
                onClick={() => onEdit(row.original, "reports", "browse")}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onEdit(row.original, "reports", "browse");
                  }
                }}
              >
                {row.getVisibleCells().map((cell) => (
                  <TableCell key={cell.id} className="px-3 py-2.5 text-sm">
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow className="border-t border-border/50 bg-[var(--fleet-surface)]/80 font-medium hover:bg-[var(--fleet-surface)]/80">
              <TableCell className="whitespace-nowrap py-1.5 font-sans text-xs font-medium text-foreground/80">
                {footerLabel ?? fleetCopy.table.totals(lines.length)}
              </TableCell>
              <TableCell colSpan={hideDepot ? 1 : 2} className="py-1.5" />
              <TableCell className="whitespace-nowrap py-1.5 font-mono text-sm tabular-nums text-foreground">
                {total == null ? null : (
                  <FormattedAmount
                    text={formatMoney(total, baseCurrency, true, formatLocale)}
                  />
                )}
              </TableCell>
              <TableCell className="py-1.5" />
              <TableCell className="py-1.5" />
            </TableRow>
          </TableFooter>
        </Table>
      </div>
      {showAddButton && onAdd ? (
        <div className="flex justify-start pt-1">
          <Button
            type="button"
            variant="outline"
            data-testid="fleet-statement-add-inline"
            className="h-11 captain-touch md:h-10"
            onClick={onAdd}
          >
            <Plus className="size-4" aria-hidden />
            <span>{t("statement.menu")}</span>
          </Button>
        </div>
      ) : null}
    </>
  );
}

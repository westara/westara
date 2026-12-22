"use client";

import { AlertCircle } from "lucide-react";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useReportsCopy } from "@/hooks/use-reports-copy";
import { formatCashTreasuryLabel } from "@/lib/captain/bridge/treasury-shared";

import {
  REPORTS_ROW_BASE_CLASS,
  REPORTS_SUMMARY_TABLE_SHELL_CLASS,
  REPORTS_TABLE_HEAD_CLASS,
  REPORTS_TABLE_HEAD_RIGHT_CLASS,
} from "@/lib/captain/reports/reports-ui-shared";
import type {
  YearEndAumImportConflictPolicy,
  YearEndAumImportPreview,
  YearEndAumImportRow,
  YearEndAumRowOverride,
  YearEndAumRowOverrides,
} from "@/lib/captain/reports/year-end-aum-import-shared";
import { resolveImportRowStatus } from "@/lib/captain/reports/year-end-aum-import-shared";
import { cn } from "@/lib/utils";

type YearEndAumImportPreviewProps = {
  preview: YearEndAumImportPreview;
  existingYears: ReadonlySet<number>;
  conflictPolicy: YearEndAumImportConflictPolicy;
  onConflictPolicyChange?: (policy: YearEndAumImportConflictPolicy) => void;
  rowOverrides?: YearEndAumRowOverrides;
  onRowOverrideChange?: (year: number, action: YearEndAumRowOverride) => void;
  showPolicyControls?: boolean;
  showRowOverrides?: boolean;
  compact?: boolean;
  baseCurrency?: string;
  /** Primary action (e.g. Import) aligned with policy controls. */
  headerAction?: ReactNode;
};

export function YearEndAumImportPreviewTable({
  preview,
  existingYears,
  conflictPolicy,
  onConflictPolicyChange,
  rowOverrides = {},
  onRowOverrideChange,
  showPolicyControls = true,
  showRowOverrides = false,
  compact = false,
  baseCurrency = "EUR",
  headerAction,
}: YearEndAumImportPreviewProps) {
  const copy = useReportsCopy();
  const cashLabel = formatCashTreasuryLabel([baseCurrency], copy.common.cash);
  const conflictCount = preview.rows.filter((row) =>
    existingYears.has(row.year),
  ).length;

  return (
    <div className="space-y-4">
      {preview.errors.length > 0 ? (
        <div className="rounded-xl border border-[var(--captain-crimson)]/30 bg-[var(--captain-crimson)]/[0.06] p-4">
          <p className="flex items-center gap-2 text-sm font-medium text-[var(--captain-crimson)]">
            <AlertCircle className="size-4 shrink-0" aria-hidden />
            {copy.aum.import.parseNotes}
          </p>
          <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
            {preview.errors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {preview.rows.length > 0 ? (
        <>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <div className="min-w-0 space-y-0.5">
              <p className="text-sm font-medium">
                {copy.aum.import.previewTitle(
                  preview.rows.length,
                  preview.sheetName,
                )}
              </p>
              {conflictCount > 0 ? (
                <p className="text-xs text-muted-foreground">
                  {copy.aum.import.conflictsInRegistry(conflictCount)}
                </p>
              ) : null}
            </div>
            {(showPolicyControls && onConflictPolicyChange) || headerAction ? (
              <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center sm:justify-end sm:gap-3">
                {showPolicyControls && onConflictPolicyChange ? (
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {copy.aum.import.existingYears}
                    </span>
                    <SegmentedControl
                      className="captain-segmented--calm w-full min-w-0 sm:w-auto"
                      aria-label={copy.aum.import.existingYearsPolicyAria}
                      value={conflictPolicy}
                      onChange={onConflictPolicyChange}
                      options={[
                        {
                          value: "update",
                          label: copy.common.update,
                        },
                        {
                          value: "skip",
                          label: copy.common.skip,
                        },
                      ]}
                    />
                  </div>
                ) : null}
                {headerAction}
              </div>
            ) : null}
          </div>

          <div className={REPORTS_SUMMARY_TABLE_SHELL_CLASS}>
            <Table>
              <TableHeader>
                <TableRow className="border-0 hover:bg-transparent">
                  <TableHead className={REPORTS_TABLE_HEAD_CLASS}>
                    {copy.common.year}
                  </TableHead>
                  <TableHead className={REPORTS_TABLE_HEAD_CLASS}>
                    {copy.common.status}
                  </TableHead>
                  {!compact ? (
                    <>
                      <TableHead className={REPORTS_TABLE_HEAD_RIGHT_CLASS}>
                        {copy.common.stocks}
                      </TableHead>
                      <TableHead className={REPORTS_TABLE_HEAD_RIGHT_CLASS}>
                        {copy.common.btc}
                      </TableHead>
                      <TableHead className={REPORTS_TABLE_HEAD_RIGHT_CLASS}>
                        {cashLabel}
                      </TableHead>
                      <TableHead className={REPORTS_TABLE_HEAD_RIGHT_CLASS}>
                        {copy.common.tax}
                      </TableHead>
                    </>
                  ) : null}
                  <TableHead className={REPORTS_TABLE_HEAD_RIGHT_CLASS}>
                    {copy.common.total}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {preview.rows.map((row) => (
                  <ImportPreviewRow
                    key={row.year}
                    row={row}
                    existingYears={existingYears}
                    conflictPolicy={conflictPolicy}
                    rowOverride={rowOverrides[row.year]}
                    onRowOverrideChange={onRowOverrideChange}
                    showRowOverrides={showRowOverrides}
                    compact={compact}
                  />
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      ) : null}
    </div>
  );
}

function ImportPreviewRow({
  row,
  existingYears,
  conflictPolicy,
  rowOverride,
  onRowOverrideChange,
  showRowOverrides,
  compact,
}: {
  row: YearEndAumImportRow;
  existingYears: ReadonlySet<number>;
  conflictPolicy: YearEndAumImportConflictPolicy;
  rowOverride?: YearEndAumRowOverride;
  onRowOverrideChange?: (year: number, action: YearEndAumRowOverride) => void;
  showRowOverrides: boolean;
  compact: boolean;
}) {
  const { money } = useFormatBaseMoney();
  const exists = existingYears.has(row.year);
  const copy = useReportsCopy();
  const status = resolveImportRowStatus(
    row.year,
    existingYears,
    conflictPolicy,
    rowOverride,
  );
  const statusLabel = copy.importStatusLabel(status.statusKey);
  const canOverride = showRowOverrides && exists && onRowOverrideChange;

  return (
    <TableRow className={REPORTS_ROW_BASE_CLASS}>
      <TableCell className="font-medium">{row.year}</TableCell>
      <TableCell>
        {canOverride ? (
          <SegmentedControl
            className={cn(
              "captain-segmented--calm w-auto shrink-0",
              "[&_.captain-segmented-item]:h-8 [&_.captain-segmented-item]:min-h-8",
              "[&_.captain-segmented-item]:flex-none [&_.captain-segmented-item]:px-2.5",
              "[&_.captain-segmented-item]:text-xs",
            )}
            aria-label={`${row.year} ${copy.common.status}`}
            value={status.action === "skip" ? "skip" : "upsert"}
            onChange={(action) => onRowOverrideChange(row.year, action)}
            options={[
              { value: "upsert", label: copy.common.update },
              { value: "skip", label: copy.common.skip },
            ]}
          />
        ) : (
          <Badge
            variant="outline"
            className={cn(
              "text-xs",
              status.statusKey === "skip"
                ? "text-muted-foreground"
                : status.statusKey === "update"
                  ? "border-[var(--captain-gold)]/40 text-[var(--captain-gold-dim)]"
                  : undefined,
            )}
          >
            {statusLabel}
          </Badge>
        )}
      </TableCell>
      {!compact ? (
        <>
          <TableCell className="text-right font-mono text-sm tabular-nums">
            {row.stocksEur != null ? money(row.stocksEur) : "—"}
          </TableCell>
          <TableCell className="text-right font-mono text-sm tabular-nums">
            {row.btcEur != null ? money(row.btcEur) : "—"}
          </TableCell>
          <TableCell className="text-right font-mono text-sm tabular-nums">
            {row.cashEur != null ? money(row.cashEur) : "—"}
          </TableCell>
          <TableCell className="text-right font-mono text-sm tabular-nums">
            {row.taxRefundEur != null ? money(row.taxRefundEur) : "—"}
          </TableCell>
        </>
      ) : null}
      <TableCell className="text-right font-mono text-sm font-semibold tabular-nums text-[var(--captain-gold)]">
        {money(row.totalAum)}
      </TableCell>
    </TableRow>
  );
}

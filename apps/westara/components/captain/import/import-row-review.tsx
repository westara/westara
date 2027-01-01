"use client";

import { useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useImportCopy } from "@/hooks/use-import-copy";
import { showAttentionFilterControl } from "@/lib/captain/core/multi-filter-shared";
import type {
  ImportRowManifestEntry,
  ImportRowManifestStats,
  ImportRowStatus,
  ImportSheetKey,
} from "@/lib/captain/core/types";
import {
  rowViewForAccount,
  splitImportTradeLine,
} from "@/lib/captain/import/import-confirm-focus-shared";
import { importTransactionTypeKey } from "@/lib/captain/import/import-copy-keys";
import {
  displayTickerForManifestEntry,
  type TransactionInstrumentMapping,
} from "@/lib/captain/import/import-instrument-map-shared";
import { REPORTS_TABLE_HEAD_CLASS } from "@/lib/captain/reports/reports-ui-shared";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 50;

const IMPORT_TRADE_TYPES = new Set([
  "buy",
  "sell",
  "dividend",
  "stock_split",
  "transfer_in",
  "transfer_out",
  "fee",
  "opening_balance",
]);

/** The symbol step already says how the ticker was chosen. */
const LINE_NOTE_SKIP = new Set(["info_ticker_inferred"]);

type RowFilter = "all" | "issues" | "suspicious" | "duplicates" | "skipped";

type ImportRowReviewProps = {
  entries: ImportRowManifestEntry[];
  stats?: ImportRowManifestStats;
  selectedSheets: ImportSheetKey[];
  /** Captain ticker overrides — keeps Ticker column live with the instrument map. */
  instrumentMapping?: TransactionInstrumentMapping;
  /** Quieter stats + filters for sheet surfaces. */
  compact?: boolean;
  /**
   * `lines` is the short new-trade list: symbol and amount, notes only
   * when a flag still changes the read. The audit table stays `table`.
   */
  layout?: "table" | "lines";
  /** Re-label each row for this depot. The stored status is the first guess. */
  focusAccountId?: string | null;
};

export function ImportRowReview({
  entries,
  stats,
  selectedSheets,
  instrumentMapping,
  compact = false,
  layout = "table",
  focusAccountId = null,
}: ImportRowReviewProps) {
  const copy = useImportCopy();
  const { signed } = useFormatBaseMoney();
  const [filter, setFilter] = useState<RowFilter>("all");
  const [sheetFilter, setSheetFilter] = useState<ImportSheetKey | "all">("all");
  const [page, setPage] = useState(0);
  const viewedEntries = useMemo(
    () =>
      focusAccountId
        ? entries.map((entry) => rowViewForAccount(entry, focusAccountId))
        : entries,
    [entries, focusAccountId],
  );
  const displayStats = useMemo(() => {
    if (!focusAccountId) return stats;
    const next: ImportRowManifestStats = {
      clean: 0,
      info: 0,
      suspicious: 0,
      skipped: 0,
      importing: 0,
    };
    for (const entry of viewedEntries) {
      next[entry.status] += 1;
      if (entry.willImport) next.importing += 1;
    }
    return next;
  }, [focusAccountId, stats, viewedEntries]);

  const allQuiet =
    displayStats != null &&
    displayStats.suspicious === 0 &&
    displayStats.skipped === 0 &&
    displayStats.info === 0 &&
    displayStats.clean === displayStats.importing;
  const issueMatchCount =
    displayStats != null
      ? displayStats.suspicious + displayStats.skipped + displayStats.info
      : viewedEntries.filter((entry) => entry.status !== "clean").length;
  const showIssueFilters = showAttentionFilterControl(
    filter !== "all",
    issueMatchCount,
  );

  const onlyDuplicateSkips =
    displayStats != null &&
    displayStats.skipped > 0 &&
    displayStats.suspicious === 0 &&
    displayStats.info === 0;

  const statusBadge = (status: ImportRowStatus) => {
    switch (status) {
      case "clean":
        return (
          <Badge
            variant="outline"
            className="h-5 border-[hsl(142_76%_36%)]/40 py-0 leading-5 text-[hsl(142_76%_50%)]"
          >
            {copy.rowReview.status.clean}
          </Badge>
        );
      case "info":
        return (
          <Badge variant="secondary" className="h-5 py-0 leading-5">
            {copy.rowReview.status.info}
          </Badge>
        );
      case "suspicious":
        return (
          <Badge
            variant="outline"
            className="h-5 border-[var(--captain-gold)]/40 py-0 leading-5 text-[var(--captain-gold)]"
          >
            {copy.rowReview.status.excluded}
          </Badge>
        );
      default:
        return (
          <Badge
            variant="outline"
            className="h-5 border-[var(--captain-crimson)]/40 py-0 leading-5 text-[var(--captain-crimson)]"
          >
            {copy.rowReview.status.skipped}
          </Badge>
        );
    }
  };

  const filtered = useMemo(() => {
    return viewedEntries.filter((entry) => {
      if (sheetFilter !== "all" && entry.sheet !== sheetFilter) return false;
      if (filter === "suspicious") return entry.status === "suspicious";
      if (filter === "duplicates") {
        return entry.flags.some((flag) => flag.code.startsWith("duplicate_"));
      }
      if (filter === "skipped") return entry.status === "skipped";
      if (filter === "issues") return entry.status !== "clean";
      return true;
    });
  }, [viewedEntries, filter, sheetFilter]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageRows = filtered.slice(
    safePage * PAGE_SIZE,
    safePage * PAGE_SIZE + PAGE_SIZE,
  );
  const hideShowingCount =
    pageCount <= 1 && pageRows.length === filtered.length;

  if (viewedEntries.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">{copy.rowReview.empty}</p>
    );
  }

  if (layout === "lines") {
    return (
      <ul
        className="divide-y divide-border/40"
        data-testid="import-new-trade-lines"
      >
        {viewedEntries.map((row) => {
          const notes = row.flags
            .filter((flag) => !LINE_NOTE_SKIP.has(flag.code))
            .map((flag) => copy.rowFlag(flag));
          const parsed = splitImportTradeLine(row.summary);
          const sideLabel =
            parsed.type && IMPORT_TRADE_TYPES.has(parsed.type)
              ? copy.translate(importTransactionTypeKey(parsed.type))
              : parsed.type;
          const amountLabel =
            parsed.amountEur == null ? null : signed(parsed.amountEur);
          const ticker = displayTickerForManifestEntry(row, instrumentMapping);
          return (
            <li
              key={`${row.sheet}-${row.row}-${row.summary}`}
              className="space-y-0.5 py-2.5 first:pt-1"
            >
              {amountLabel != null && sideLabel != null ? (
                <div className="grid grid-cols-[minmax(4.5rem,auto)_minmax(0,1fr)_auto] items-baseline gap-x-3">
                  <span className="font-mono text-base font-medium text-foreground sm:text-sm">
                    {ticker}
                  </span>
                  <span className="text-base text-foreground sm:text-sm">
                    {sideLabel}
                  </span>
                  <span className="text-right font-mono text-base tabular-nums text-foreground sm:text-sm">
                    {amountLabel}
                  </span>
                </div>
              ) : (
                <div className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-4">
                  <span className="font-mono text-base font-medium text-foreground sm:text-sm">
                    {ticker}
                  </span>
                  <p className="text-base text-foreground sm:text-sm">
                    {row.summary}
                  </p>
                </div>
              )}
              {notes.length > 0 ? (
                <p className="captain-type-meta text-muted-foreground">
                  {notes.join(" · ")}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <div className="space-y-3">
      {displayStats ? (
        allQuiet ? (
          <p className="captain-type-meta text-muted-foreground">
            {copy.rowReview.stats.allReady(displayStats.importing)}
          </p>
        ) : onlyDuplicateSkips ? (
          <p className="captain-type-meta text-muted-foreground">
            {copy.rowReview.stats.readyWithSkips(
              displayStats.importing,
              displayStats.skipped,
            )}
          </p>
        ) : (
          <div className="flex flex-wrap gap-1.5 text-xs">
            {displayStats.clean > 0 ? (
              <span className="rounded-md border border-[hsl(142_76%_36%)]/25 bg-[hsl(142_76%_36%)]/8 px-2 py-1 font-medium text-[hsl(142_76%_45%)]">
                {copy.rowReview.stats.clean(displayStats.clean)}
              </span>
            ) : null}
            {displayStats.info > 0 ? (
              <span className="rounded-md border border-border/50 bg-muted/20 px-2 py-1 font-medium text-muted-foreground">
                {copy.rowReview.stats.info(displayStats.info)}
              </span>
            ) : null}
            {displayStats.suspicious > 0 ? (
              <span className="rounded-md border border-[var(--captain-gold)]/25 bg-[var(--captain-gold)]/8 px-2 py-1 font-medium text-[var(--captain-gold)]">
                {copy.rowReview.stats.excluded(displayStats.suspicious)}
              </span>
            ) : null}
            {displayStats.skipped > 0 ? (
              <span className="rounded-md border border-[var(--captain-crimson)]/25 bg-[var(--captain-crimson)]/8 px-2 py-1 font-medium text-[var(--captain-crimson)]">
                {copy.rowReview.stats.skipped(displayStats.skipped)}
              </span>
            ) : null}
            {displayStats.importing > 0 ? (
              <span className="rounded-md border border-border/50 bg-muted/15 px-2 py-1 font-mono tabular-nums text-foreground">
                {copy.rowReview.stats.importing(displayStats.importing)}
              </span>
            ) : null}
          </div>
        )
      ) : null}

      {/* Filters: show when there are issues/skips or multiple sheets */}
      {showIssueFilters || selectedSheets.length > 1 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {(showIssueFilters
            ? copy.rowReview.filterOptions
            : copy.rowReview.filterOptions.filter((o) => o.value === "all")
          ).map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={filter === option.value}
              className={cn(
                "captain-touch inline-flex h-9 min-h-9 items-center rounded-full border px-3 text-xs font-medium transition-colors duration-captain-whisper",
                filter === option.value
                  ? "border-[var(--captain-gold)]/35 bg-[var(--captain-gold)]/12 text-[var(--captain-gold)]"
                  : "border-border/60 bg-transparent text-muted-foreground hover:text-foreground",
              )}
              onClick={() => {
                setFilter(option.value);
                setPage(0);
              }}
            >
              {option.label}
            </button>
          ))}
          {selectedSheets.length > 1 ? (
            <select
              value={sheetFilter}
              onChange={(e) => {
                setSheetFilter(e.target.value as ImportSheetKey | "all");
                setPage(0);
              }}
              className="captain-select captain-focus-ring h-9 min-h-9 w-auto px-2.5 text-xs"
              aria-label={copy.rowReview.filterBySheetAria}
            >
              <option value="all">{copy.rowReview.allSheets}</option>
              {selectedSheets.map((sheet) => (
                <option key={sheet} value={sheet}>
                  {copy.sheetShortLabel(sheet)}
                </option>
              ))}
            </select>
          ) : null}
        </div>
      ) : null}

      {!hideShowingCount ? (
        <p className="captain-type-meta text-muted-foreground">
          {copy.rowReview.showingRows(
            pageRows.length,
            filtered.length,
            viewedEntries.length,
          )}
        </p>
      ) : null}

      <div
        className={cn(
          "fleet-table-shell fleet-table-shell--calm max-h-72 overflow-auto rounded-lg border border-border/40",
          compact && "max-h-64",
        )}
      >
        <table className="w-full text-left text-xs leading-5">
          <thead className="sticky top-0 z-[1] bg-background/95 backdrop-blur-sm">
            <tr>
              <th className={cn(REPORTS_TABLE_HEAD_CLASS, "px-3")}>
                {copy.rowReview.table.status}
              </th>
              {!compact ? (
                <th className={cn(REPORTS_TABLE_HEAD_CLASS, "px-3")}>
                  {copy.rowReview.table.sheet}
                </th>
              ) : null}
              <th className={cn(REPORTS_TABLE_HEAD_CLASS, "px-3")}>
                {copy.rowReview.table.row}
              </th>
              <th className={cn(REPORTS_TABLE_HEAD_CLASS, "px-3")}>
                {copy.rowReview.table.ticker}
              </th>
              {!compact ? (
                <th className={cn(REPORTS_TABLE_HEAD_CLASS, "px-3")}>
                  {copy.rowReview.table.wkn}
                </th>
              ) : null}
              {!compact ? (
                <th className={cn(REPORTS_TABLE_HEAD_CLASS, "px-3")}>
                  {copy.rowReview.table.isin}
                </th>
              ) : null}
              <th className={cn(REPORTS_TABLE_HEAD_CLASS, "px-3")}>
                {copy.rowReview.table.summary}
              </th>
              <th className={cn(REPORTS_TABLE_HEAD_CLASS, "px-3")}>
                {copy.rowReview.table.flags}
              </th>
            </tr>
          </thead>
          <tbody>
            {pageRows.length === 0 ? (
              <tr>
                <td
                  colSpan={compact ? 5 : 8}
                  className="px-3 py-8 text-center text-muted-foreground"
                >
                  {copy.rowReview.emptyFilter}
                </td>
              </tr>
            ) : (
              pageRows.map((row) => (
                <tr
                  key={`${row.sheet}-${row.row}-${row.summary}`}
                  className={cn(
                    "border-t border-border/30",
                    row.status === "skipped" && "opacity-70",
                  )}
                >
                  <td className="px-3 py-2 align-top">
                    <span className="inline-flex h-5 items-center">
                      {statusBadge(row.status)}
                    </span>
                  </td>
                  {!compact ? (
                    <td className="px-3 py-2 align-top text-muted-foreground">
                      {copy.sheetShortLabel(row.sheet)}
                    </td>
                  ) : null}
                  <td className="px-3 py-2 align-top font-mono tabular-nums whitespace-nowrap">
                    {row.row > 0 ? row.row : "—"}
                  </td>
                  <td className="px-3 py-2 align-top font-mono font-medium whitespace-nowrap">
                    {displayTickerForManifestEntry(row, instrumentMapping)}
                  </td>
                  {!compact ? (
                    <td className="px-3 py-2 align-top font-mono text-muted-foreground whitespace-nowrap">
                      {row.wkn ?? ""}
                    </td>
                  ) : null}
                  {!compact ? (
                    <td className="px-3 py-2 align-top font-mono text-muted-foreground whitespace-nowrap">
                      {row.isin ?? ""}
                    </td>
                  ) : null}
                  <td className="px-3 py-2 align-top">{row.summary}</td>
                  <td className="px-3 py-2 align-top">
                    {row.flags.length === 0 ? (
                      <span className="text-muted-foreground">—</span>
                    ) : (
                      <ul className="space-y-0.5 text-muted-foreground">
                        {row.flags.map((flag) => (
                          <li key={`${flag.code}-${flag.message}`}>
                            {copy.rowFlag(flag)}
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {pageCount > 1 ? (
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            className="captain-button captain-button-outline captain-focus-ring captain-touch h-9 min-h-9 px-3 text-xs disabled:opacity-50"
            disabled={safePage === 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
          >
            {copy.rowReview.previous}
          </button>
          <span className="font-mono text-xs tabular-nums text-muted-foreground">
            {copy.rowReview.page(safePage + 1, pageCount)}
          </span>
          <button
            type="button"
            className="captain-button captain-button-outline captain-focus-ring captain-touch h-9 min-h-9 px-3 text-xs disabled:opacity-50"
            disabled={safePage >= pageCount - 1}
            onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
          >
            {copy.rowReview.next}
          </button>
        </div>
      ) : null}
    </div>
  );
}

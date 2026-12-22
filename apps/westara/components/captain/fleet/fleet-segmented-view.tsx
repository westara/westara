"use client";

import { type ReactNode, useMemo } from "react";
import { FleetBtcTable } from "@/components/captain/fleet/fleet-btc-table";
import { FleetCashTable } from "@/components/captain/fleet/fleet-cash-table";
import { FleetEquitiesTable } from "@/components/captain/fleet/fleet-equities-table";
import { FleetFxWhisper } from "@/components/captain/fleet/fleet-fx-whisper";
import { FleetInvestingPrinciplesStrip } from "@/components/captain/fleet/fleet-investing-principles-strip";
import {
  type FleetSleeveDetailLine,
  type FleetSleeveFilterItem,
  FleetSleeveTabs,
} from "@/components/captain/fleet/fleet-sleeve-tabs";
import { FleetStatementTable } from "@/components/captain/fleet/fleet-statement-table";
import type {
  StatementReportMode,
  StatementSheetTab,
} from "@/components/captain/fleet/statement-sheet";

import { useFleetCopy } from "@/hooks/use-fleet-copy";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { formatDate, formatQtyCompact } from "@/lib/captain/core/formatters";
import { shouldShowFilteredSection } from "@/lib/captain/core/multi-filter-shared";
import { computeSleeveDayChange } from "@/lib/captain/fleet/fleet-day-change-shared";
import {
  fleetCashFxValueChange,
  fleetSleeveCostSummary,
} from "@/lib/captain/fleet/fleet-focus-shared";
import { collectActiveFxPairs } from "@/lib/captain/fleet/fleet-fx-pairs-shared";
import { fleetSleeveFilterShares } from "@/lib/captain/fleet/fleet-hero-shared";
import {
  computeFleetTotals,
  type FleetAccount,
  type FleetRow,
  type FleetSleeveTab,
  type FleetViewMode,
  fleetBitcoinQuantityCaption,
  fleetBitcoinSleeveTitle,
  type PartitionedFleetRows,
  sumFleetMarketValue,
} from "@/lib/captain/fleet/fleet-shared";
import { XBT_LIVE_CREDIT_URL } from "@/lib/captain/pricing/xbt-live-shared";
import {
  type StatementLine,
  statementBaseTotals,
  statementStandSummary,
} from "@/lib/captain/statements/statement-shared";

type FleetSegmentedViewProps = {
  /** Alle stays Alle. An empty sleeve URL is already resolved by the page. */
  viewMode: FleetViewMode;
  /** Search-filtered rows for the open table. */
  partitioned: PartitionedFleetRows;
  /** Full book. The filter bar and the sleeve line read this, not the search. */
  book: PartitionedFleetRows;
  /** Positions in the book before search and account filters. */
  bookCounts: Record<FleetSleeveTab, number>;
  /** Search and Filter above the table. Import lives in the page menu. */
  toolbar?: ReactNode;
  onViewModeChange: (mode: FleetViewMode) => void;
  totalAum: number;
  accounts: FleetAccount[];
  baseCurrency: string;
  fxAsOf?: string | null;
  fxStale?: boolean;
  highlightSymbol?: string;
  accountFilters: string[];
  hasActiveFilters?: boolean;
  onClearFilters?: () => void;
  onAddPosition?: () => void;
  onConfigureFeed?: (row: FleetRow) => void;
  onFleetRebuilt?: () => void | Promise<void>;
  /** Report lines for the open table (search and depot filters applied). */
  statementLines?: StatementLine[];
  /** Report lines in the book, before search. The sleeve card reads this. */
  statementBookLines?: StatementLine[];
  onEditStatementLine?: (
    line: StatementLine,
    tab?: StatementSheetTab,
    reportMode?: StatementReportMode,
  ) => void;
  onAddStatementLine?: () => void;
};

function sectionCost(rows: FleetRow[]): {
  unrealizedPnl: number;
  costBasis: number;
} {
  const totals = computeFleetTotals(rows);
  return { unrealizedPnl: totals.unrealizedPnl, costBasis: totals.costBasis };
}

export function FleetSegmentedView({
  viewMode,
  partitioned,
  book,
  bookCounts,
  toolbar = null,
  onViewModeChange,
  totalAum,
  accounts,
  baseCurrency,
  fxAsOf,
  fxStale = false,
  highlightSymbol,
  accountFilters,
  hasActiveFilters,
  onClearFilters,
  onAddPosition,
  onConfigureFeed,
  onFleetRebuilt,
  statementLines = [],
  statementBookLines = [],
  onEditStatementLine,
  onAddStatementLine,
}: FleetSegmentedViewProps) {
  const fleetCopy = useFleetCopy();
  const formatLocale = useFormatLocale();
  const shownMode: FleetViewMode = viewMode === "xbt" ? "btc" : viewMode;

  const sectionTitles = useMemo(() => {
    const label = (id: FleetViewMode, fallback: string) =>
      fleetCopy.viewModes.find((mode) => mode.value === id)?.label ?? fallback;
    return {
      all: label("all", "All"),
      equities: label("equities", "Investments"),
      cash: label("cash", "Cash"),
      btc: label("btc", "Bitcoin BTC"),
      xbt: label("xbt", "Bitcoin XBT"),
      statement: label("statement", "Fonds"),
    };
  }, [fleetCopy.viewModes]);

  const filter = useMemo(() => {
    const shortcut = (id: FleetViewMode) =>
      fleetCopy.viewModes.find((mode) => mode.value === id)?.shortcut;
    const equityValue = sumFleetMarketValue(book.equities);
    const cashValue = sumFleetMarketValue(book.cash);
    const bitcoinRows = [...book.btc, ...book.xbt];
    const bitcoinValue = sumFleetMarketValue(bitcoinRows);
    const statementTotals = statementBaseTotals(statementBookLines);
    const statementValue = statementTotals.known;
    const shares = fleetSleeveFilterShares(
      {
        equities: equityValue,
        cash: cashValue,
        btc: bitcoinValue,
        statement: statementValue,
      },
      totalAum,
    );
    const items: FleetSleeveFilterItem[] = [
      { id: "all", title: sectionTitles.all, shortcut: shortcut("all") },
    ];
    const sleeve = (
      id: FleetSleeveTab,
      title: string,
      weightPct: number,
      present: boolean,
      marketValue: number | null = null,
    ) => {
      if (!present) return;
      items.push({ id, title, weightPct, marketValue, shortcut: shortcut(id) });
    };
    sleeve(
      "equities",
      sectionTitles.equities,
      shares.equities,
      bookCounts.equities > 0,
      equityValue,
    );
    sleeve(
      "cash",
      sectionTitles.cash,
      shares.cash,
      bookCounts.cash > 0,
      cashValue,
    );
    sleeve(
      "btc",
      fleetBitcoinSleeveTitle({
        hasBtc: bookCounts.btc > 0,
        hasXbt: bookCounts.xbt > 0,
        btc: sectionTitles.btc,
        xbt: sectionTitles.xbt,
        both: fleetCopy.bitcoinSleeve,
      }),
      shares.btc,
      bookCounts.btc + bookCounts.xbt > 0,
      bitcoinValue,
    );
    sleeve(
      "statement",
      sectionTitles.statement,
      shares.statement,
      bookCounts.statement > 0 || shownMode === "statement",
      statementTotals.complete,
    );

    let detail: FleetSleeveDetailLine | null = null;
    if (shownMode === "cash") {
      const fx = fleetCashFxValueChange(book.cash, baseCurrency);
      detail = {
        marketValue: cashValue,
        unrealizedPnl: fx?.unrealizedPnl ?? null,
        unrealizedPct: fx?.unrealizedPct ?? null,
      };
    } else if (shownMode === "equities" || shownMode === "btc") {
      const rows = shownMode === "btc" ? bitcoinRows : book.equities;
      const day = computeSleeveDayChange(rows);
      const cost = sectionCost(rows);
      const summary = fleetSleeveCostSummary(
        cost.unrealizedPnl,
        cost.costBasis,
      );
      const marketValue = shownMode === "btc" ? bitcoinValue : equityValue;
      detail = {
        marketValue,
        quantityLabel:
          shownMode === "btc"
            ? fleetBitcoinQuantityCaption(rows, (qty) =>
                formatQtyCompact(qty, formatLocale, 3),
              )
            : undefined,
        dayChange: day?.dayChange ?? null,
        dayChangePct: day?.dayChangePct ?? null,
        unrealizedPnl: summary?.unrealizedPnl ?? null,
        unrealizedPct: summary?.unrealizedPct ?? null,
      };
    } else if (shownMode === "statement") {
      const stand = statementStandSummary(statementBookLines);
      detail = {
        marketValue: statementTotals.complete,
        quantityLabel:
          stand?.kind === "date"
            ? formatDate(stand.asOf, formatLocale)
            : undefined,
      };
    }
    return { items, detail };
  }, [
    baseCurrency,
    book.btc,
    book.cash,
    book.equities,
    book.xbt,
    bookCounts.btc,
    bookCounts.cash,
    bookCounts.equities,
    bookCounts.xbt,
    fleetCopy.viewModes,
    formatLocale,
    sectionTitles.all,
    fleetCopy.bitcoinSleeve,
    sectionTitles.btc,
    sectionTitles.xbt,
    sectionTitles.cash,
    sectionTitles.equities,
    sectionTitles.statement,
    statementBookLines,
    totalAum,
    shownMode,
    bookCounts.statement,
  ]);

  const bitcoinRows = useMemo(
    () => [...partitioned.btc, ...partitioned.xbt],
    [partitioned.btc, partitioned.xbt],
  );

  const fxRows = useMemo(() => {
    if (shownMode === "cash") return partitioned.cash;
    if (shownMode === "btc") return bitcoinRows;
    if (shownMode === "equities") return partitioned.equities;
    return [...partitioned.equities, ...partitioned.cash, ...bitcoinRows];
  }, [bitcoinRows, partitioned.cash, partitioned.equities, shownMode]);

  const fxPairs = useMemo(
    () => collectActiveFxPairs(fxRows, baseCurrency).pairs,
    [baseCurrency, fxRows],
  );

  const bitcoinPool = bookCounts.btc + bookCounts.xbt;
  const showEquities =
    shownMode === "equities" ||
    (shownMode === "all" &&
      shouldShowFilteredSection({
        visibleCount: partitioned.equities.length,
        poolCount: bookCounts.equities,
        hasActiveFilters: Boolean(hasActiveFilters),
      }));
  const showCash =
    shownMode === "cash" ||
    (shownMode === "all" &&
      shouldShowFilteredSection({
        visibleCount: partitioned.cash.length,
        poolCount: bookCounts.cash,
        hasActiveFilters: Boolean(hasActiveFilters),
      }));
  const showBtc =
    shownMode === "btc" ||
    (shownMode === "all" &&
      shouldShowFilteredSection({
        visibleCount: bitcoinRows.length,
        poolCount: bitcoinPool,
        hasActiveFilters: Boolean(hasActiveFilters),
      }));
  const showStatement =
    shownMode === "statement" ||
    (shownMode === "all" &&
      shouldShowFilteredSection({
        visibleCount: statementLines.length,
        poolCount: bookCounts.statement,
        hasActiveFilters: Boolean(hasActiveFilters),
      }));
  const namedSections =
    shownMode === "all" &&
    Number(showEquities) +
      Number(showCash) +
      Number(showBtc) +
      Number(showStatement) >
      1;
  const noneVisible = !showEquities && !showCash && !showBtc && !showStatement;
  const showInvestingPrinciples =
    shownMode === "all" || shownMode === "equities";

  return (
    <div className="fleet-sleeve-stack flex min-w-0 flex-col">
      <FleetSleeveTabs
        items={filter.items}
        active={shownMode}
        detail={filter.detail}
        baseCurrency={baseCurrency}
        onChange={onViewModeChange}
      />
      <div className="fleet-sleeve-table-group flex min-w-0 flex-col gap-4">
        {toolbar}
        <section
          id={`fleet-sleeve-panel-${shownMode}`}
          aria-labelledby={
            shownMode === "all" ? undefined : `fleet-sleeve-tab-${shownMode}`
          }
          aria-label={shownMode === "all" ? sectionTitles.all : undefined}
          className="flex flex-col gap-6"
        >
          {noneVisible ? (
            <p className="fleet-empty-calm py-12 text-sm text-muted-foreground">
              {fleetCopy.filteredEmptyTitle}
            </p>
          ) : null}
          {showEquities ? (
            <div className="flex flex-col gap-2">
              {namedSections ? (
                <p className="fleet-sleeve-section-label">
                  {sectionTitles.equities}
                </p>
              ) : null}
              <FleetEquitiesTable
                rows={partitioned.equities}
                footerLabel={sectionTitles.equities}
                accounts={accounts}
                baseCurrency={baseCurrency}
                fxAsOf={fxAsOf}
                fxStale={fxStale}
                highlightSymbol={highlightSymbol}
                accountFilters={accountFilters}
                hasActiveFilters={hasActiveFilters}
                onClearFilters={onClearFilters}
                onAddPosition={onAddPosition}
                onConfigureFeed={onConfigureFeed}
                onFleetRebuilt={onFleetRebuilt}
              />
            </div>
          ) : null}
          {showCash ? (
            <div className="flex flex-col gap-2">
              {namedSections ? (
                <p className="fleet-sleeve-section-label">
                  {sectionTitles.cash}
                </p>
              ) : null}
              <FleetCashTable
                rows={partitioned.cash}
                footerLabel={sectionTitles.cash}
                baseCurrency={baseCurrency}
                fxAsOf={fxAsOf}
                fxStale={fxStale}
                onFleetRebuilt={onFleetRebuilt}
              />
            </div>
          ) : null}
          {showBtc ? (
            <div className="flex flex-col gap-2">
              {namedSections ? (
                <p className="fleet-sleeve-section-label">
                  {sectionTitles.btc}
                </p>
              ) : null}
              <FleetBtcTable
                rows={bitcoinRows}
                footerLabel={sectionTitles.btc}
                baseCurrency={baseCurrency}
                fxAsOf={fxAsOf}
                fxStale={fxStale}
                highlightSymbol={highlightSymbol}
                onConfigureFeed={onConfigureFeed}
                onFleetRebuilt={onFleetRebuilt}
              />
              {book.xbt.length > 0 ? (
                <p className="captain-type-meta text-muted-foreground">
                  <a
                    className="captain-type-meta"
                    href={XBT_LIVE_CREDIT_URL}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {fleetCopy.viewXbtReference}
                  </a>
                </p>
              ) : null}
            </div>
          ) : null}
          {showStatement ? (
            <div className="flex flex-col gap-2">
              {namedSections ? (
                <p className="fleet-sleeve-section-label">
                  {sectionTitles.statement}
                </p>
              ) : null}
              <FleetStatementTable
                lines={statementLines}
                bookEmpty={statementBookLines.length === 0}
                baseCurrency={baseCurrency}
                hideDepot={accountFilters.length === 1}
                footerLabel={sectionTitles.statement}
                showAddButton={shownMode === "statement"}
                onEdit={(line, tab, reportMode) =>
                  onEditStatementLine?.(line, tab, reportMode)
                }
                onAdd={onAddStatementLine}
              />
            </div>
          ) : null}
          <FleetFxWhisper
            pairs={fxPairs}
            baseCurrency={baseCurrency}
            stale={fxStale}
            className="pt-2"
          />
        </section>
      </div>
      {showInvestingPrinciples ? <FleetInvestingPrinciplesStrip /> : null}
    </div>
  );
}

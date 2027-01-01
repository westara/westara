"use client";

import { LogbookTradeValueCell } from "@/components/captain/logbook-realized-pnl";
import {
  LogbookSymbolHeaderRow,
  LogbookSymbolSubtotalRows,
} from "@/components/captain/logbook-symbol-group-ui";
import {
  LOGBOOK_COL_ACCOUNT,
  LOGBOOK_COL_ACCOUNT_HEAD,
  LOGBOOK_COL_FEE_TAX,
  LOGBOOK_COL_FEE_TAX_HEAD,
  LOGBOOK_COL_PRICE,
  LOGBOOK_COL_PRICE_HEAD,
  LOGBOOK_COL_VALUE,
  LOGBOOK_COL_VALUE_HEAD,
  LogbookAccountFilterButton,
  LogbookActivityTypeBadge,
  LogbookFeedStatusBadge,
  LogbookRowMetaIcons,
  LogbookTickerLink,
} from "@/components/captain/logbook-table-ui";
import { TableSortHead } from "@/components/captain/table-sort-head";
import {
  FormattedAmount,
  FormattedDate,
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
import { TransactionBadge } from "@/components/ui/transaction-badge";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useLogbookCopy } from "@/hooks/use-logbook-copy";
import { formatDate, formatPrice } from "@/lib/captain/core/formatters";
import type { UserInstrumentRow } from "@/lib/captain/pricing/instrument-shared";
import type { LogbookGroupedSegment } from "@/lib/captain/reports/logbook-group-shared";
import { formatLogbookNativeMoneyTotal } from "@/lib/captain/reports/logbook-native-money-shared";
import { logbookRowShowsRealizedPnl } from "@/lib/captain/reports/logbook-realized-shared";
import {
  type LogbookFilterTotals,
  type LogbookRow,
  type LogbookSortColumn,
  logbookRowDisplayName,
  logbookRowFeeTaxValue,
  logbookRowIsBtcWatchReconcile,
} from "@/lib/captain/reports/logbook-shared";
import {
  logbookFilterNetCashFlowIsHeadlineSafe,
  logbookFilterQuantityIsComparable,
} from "@/lib/captain/reports/logbook-summary-strip-shared";
import {
  formatLogbookFilterTotalsQuantity,
  formatLogbookRowQuantity,
  formatLogbookTypeTotalsQuantity,
  LOGBOOK_TABLE_COLUMN_COUNT,
  LOGBOOK_TRANSACTION_DATA_ATTR,
  logbookEurClass,
  logbookRowKeyboard,
  resolveLogbookOpeningProvenance,
} from "@/lib/captain/reports/logbook-table-shared";
import { resolveLogbookDisplayPrice } from "@/lib/captain/reports/logbook-unit-price-shared";
import { numberFormatLocale } from "@/lib/i18n/config";
import { cn } from "@/lib/utils";

type LogbookTableDesktopProps = {
  pageRows: LogbookRow[];
  selectedIds: Set<string>;
  loading: boolean;
  sortBy: LogbookSortColumn;
  sortDesc: boolean;
  onToggleSort: (column: LogbookSortColumn) => void;
  allPageSelected: boolean;
  somePageSelected: boolean;
  onTogglePageSelection: () => void;
  instrumentBySymbol: Map<string, UserInstrumentRow>;
  onConfigureFeed?: (instrument: UserInstrumentRow) => void;
  onEditRow: (row: LogbookRow) => void;
  onToggleRow: (id: string) => void;
  onAccountFilter: (accountId: string) => void;
  totalCount: number;
  filterTotals: LogbookFilterTotals;
  hideFooter?: boolean;
  groupByTicker?: boolean;
  groupedSegments?: LogbookGroupedSegment[];
  highlightTransactionId?: string | null;
  baseCurrency?: string;
  hasNotesLabel?: string;
  importedLabel?: string;
  manualLabel?: string;
};

type LogbookTableDataRowProps = {
  row: LogbookRow;
  selected: boolean;
  loading: boolean;
  instrumentBySymbol: Map<string, UserInstrumentRow>;
  onConfigureFeed?: (instrument: UserInstrumentRow) => void;
  onEditRow: (row: LogbookRow) => void;
  onToggleRow: (id: string) => void;
  onAccountFilter: (accountId: string) => void;
  highlightTransactionId?: string | null;
  editTransactionAria: (symbol: string) => string;
  selectTransactionAria: (symbol: string) => string;
  formatLocale: string;
  tradeValueLabel: string;
  realizedLabel: string;
  baseCurrency?: string;
  hasNotesLabel?: string;
  importedLabel?: string;
  manualLabel?: string;
};

function LogbookTableDataRow({
  row,
  selected,
  loading,
  instrumentBySymbol,
  onConfigureFeed,
  onEditRow,
  onToggleRow,
  onAccountFilter,
  highlightTransactionId = null,
  editTransactionAria,
  selectTransactionAria,
  formatLocale,
  tradeValueLabel,
  realizedLabel,
  baseCurrency,
  hasNotesLabel,
  importedLabel,
  manualLabel,
}: LogbookTableDataRowProps) {
  const logbookCopy = useLogbookCopy();
  const isHighlighted = highlightTransactionId === row.id;
  const isExit = logbookRowShowsRealizedPnl(
    row.transactionType,
    row.externalRef,
  );
  const isAdjustment = logbookRowIsBtcWatchReconcile(row);
  const hasNotes = Boolean(row.notes?.trim());
  const openingProvenance = resolveLogbookOpeningProvenance({
    transactionType: row.transactionType,
    hasImportHash: row.hasImportHash,
  });
  const displayPrice = resolveLogbookDisplayPrice(row);

  return (
    <TableRow
      tabIndex={0}
      {...{ [LOGBOOK_TRANSACTION_DATA_ATTR]: row.id }}
      className={cn(
        "fleet-row cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--captain-gold)]/40",
        selected && "bg-[var(--captain-gold)]/8",
        isHighlighted && "fleet-row--highlighted",
        loading && "opacity-60",
      )}
      onClick={() => onEditRow(row)}
      onKeyDown={(e) => logbookRowKeyboard(e, () => onEditRow(row))}
      aria-label={editTransactionAria(row.symbol)}
    >
      <TableCell className="w-10">
        <input
          type="checkbox"
          checked={selected}
          aria-label={selectTransactionAria(row.symbol)}
          className="size-4 rounded border-border accent-[var(--captain-gold)]"
          onClick={(event) => event.stopPropagation()}
          onChange={() => onToggleRow(row.id)}
        />
      </TableCell>
      <TableCell className="w-[5.5rem] whitespace-nowrap font-mono text-xs tabular-nums text-muted-foreground">
        <FormattedDate text={formatDate(row.transactionDate, formatLocale)} />
      </TableCell>
      <TableCell className="w-[6.5rem]">
        <LogbookActivityTypeBadge
          row={row}
          snapshotLabel={logbookCopy.snapshotHolding}
          adjustmentLabel={logbookCopy.balanceAdjustment}
          typeLabel={logbookCopy.typeFilterLabel(row.transactionType)}
          help={logbookCopy.balanceAdjustmentHint}
          helpAria={logbookCopy.balanceAdjustmentHelpAria}
        />
      </TableCell>
      <TableCell>
        <div className="flex items-center gap-1.5 whitespace-nowrap">
          <LogbookTickerLink
            symbol={row.symbol}
            name={row.name}
            instrumentBySymbol={instrumentBySymbol}
            onConfigureFeed={onConfigureFeed}
            className="text-sm font-medium"
          />
          <LogbookFeedStatusBadge
            symbol={row.symbol}
            name={row.name}
            instrumentBySymbol={instrumentBySymbol}
            onConfigureFeed={onConfigureFeed}
          />
        </div>
      </TableCell>
      <TableCell className="max-w-[180px] text-sm text-muted-foreground">
        <span className="inline-flex max-w-full items-center gap-1.5">
          <span className="truncate">
            {logbookRowDisplayName(row, logbookCopy.balanceAdjustmentName)}
          </span>
          <LogbookRowMetaIcons
            openingProvenance={openingProvenance}
            hasNotes={hasNotes && !isAdjustment}
            importedLabel={importedLabel ?? ""}
            manualLabel={manualLabel ?? ""}
            hasNotesLabel={hasNotesLabel ?? ""}
          />
        </span>
      </TableCell>
      <TableCell className="text-right font-mono text-sm font-medium tabular-nums">
        <FormattedAmount text={formatLogbookRowQuantity(row, formatLocale)} />
      </TableCell>
      <TableCell
        className={cn(
          "text-right font-mono text-sm tabular-nums text-muted-foreground/90",
          LOGBOOK_COL_PRICE,
        )}
      >
        <FormattedAmount
          text={formatPrice(displayPrice, formatLocale, row.currency)}
        />
      </TableCell>
      <TableCell
        className={cn(
          "text-right font-mono text-sm tabular-nums text-muted-foreground/80",
          LOGBOOK_COL_FEE_TAX,
        )}
      >
        <FormattedAmount
          text={formatPrice(
            logbookRowFeeTaxValue(row.fee, row.notes, row.externalRef),
            formatLocale,
            row.currency,
          )}
        />
      </TableCell>
      <TableCell
        className={cn(
          "text-right font-mono text-sm tabular-nums text-muted-foreground/80",
          LOGBOOK_COL_FEE_TAX,
        )}
      >
        <FormattedAmount
          text={formatPrice(
            logbookRowFeeTaxValue(row.tax, row.notes, row.externalRef),
            formatLocale,
            row.currency,
          )}
        />
      </TableCell>
      <TableCell className={cn("text-right", LOGBOOK_COL_VALUE)}>
        <LogbookTradeValueCell
          amountEur={row.amountEur}
          realized={row.realizedPnl}
          isExit={isExit}
          quiet={isAdjustment}
          tradeValueLabel={tradeValueLabel}
          realizedLabel={realizedLabel}
          currency={row.currency}
          baseCurrency={baseCurrency}
        />
      </TableCell>
      <TableCell className={LOGBOOK_COL_ACCOUNT}>
        <LogbookAccountFilterButton
          accountId={row.accountId}
          accountName={row.accountName}
          accountType={row.accountType}
          onFilter={onAccountFilter}
        />
      </TableCell>
    </TableRow>
  );
}

export function LogbookTableDesktop({
  pageRows,
  selectedIds,
  loading,
  sortBy,
  sortDesc,
  onToggleSort,
  allPageSelected,
  somePageSelected,
  onTogglePageSelection,
  instrumentBySymbol,
  onConfigureFeed,
  onEditRow,
  onToggleRow,
  onAccountFilter,
  totalCount,
  filterTotals,
  hideFooter = false,
  groupByTicker = false,
  groupedSegments = [],
  highlightTransactionId = null,
  baseCurrency,
  hasNotesLabel,
  importedLabel,
  manualLabel,
}: LogbookTableDesktopProps) {
  const logbookCopy = useLogbookCopy();
  const { signed, formatLocale } = useFormatBaseMoney();
  const notesHint = hasNotesLabel ?? logbookCopy.table.hasNotes;
  const importedHint = importedLabel ?? logbookCopy.table.imported;
  const manualHint = manualLabel ?? logbookCopy.table.manual;
  const showFilterQuantity = logbookFilterQuantityIsComparable(filterTotals);
  const showFilterNetAmount = logbookFilterNetCashFlowIsHeadlineSafe(
    filterTotals.byType,
  );

  return (
    <div
      className="captain-desktop-only fleet-table-shell min-w-0 overflow-x-auto rounded-xl"
      aria-busy={loading}
    >
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="w-10">
              <input
                type="checkbox"
                checked={allPageSelected}
                ref={(input) => {
                  if (input) {
                    input.indeterminate = somePageSelected && !allPageSelected;
                  }
                }}
                aria-label={logbookCopy.table.aria.selectAllOnPage}
                className="size-4 rounded border-border accent-[var(--captain-gold)]"
                onChange={onTogglePageSelection}
              />
            </TableHead>
            <TableSortHead
              label={logbookCopy.table.columns.date}
              active={sortBy === "transactionDate"}
              desc={sortDesc}
              onClick={() => onToggleSort("transactionDate")}
            />
            <TableSortHead
              label={logbookCopy.table.columns.type}
              active={sortBy === "transactionType"}
              desc={sortDesc}
              onClick={() => onToggleSort("transactionType")}
            />
            <TableSortHead
              label={logbookCopy.table.columns.ticker}
              active={sortBy === "symbol"}
              desc={sortDesc}
              onClick={() => onToggleSort("symbol")}
            />
            <TableSortHead
              label={logbookCopy.table.columns.name}
              active={sortBy === "name"}
              desc={sortDesc}
              onClick={() => onToggleSort("name")}
            />
            <TableSortHead
              label={logbookCopy.table.columns.qty}
              active={sortBy === "quantity"}
              desc={sortDesc}
              align="right"
              onClick={() => onToggleSort("quantity")}
            />
            <TableSortHead
              label={logbookCopy.table.columns.price}
              active={sortBy === "price"}
              desc={sortDesc}
              align="right"
              className={LOGBOOK_COL_PRICE_HEAD}
              onClick={() => onToggleSort("price")}
            />
            <TableSortHead
              label={logbookCopy.table.columns.fee}
              active={sortBy === "fee"}
              desc={sortDesc}
              align="right"
              className={LOGBOOK_COL_FEE_TAX_HEAD}
              onClick={() => onToggleSort("fee")}
            />
            <TableSortHead
              label={logbookCopy.table.columns.tax}
              active={sortBy === "tax"}
              desc={sortDesc}
              align="right"
              className={LOGBOOK_COL_FEE_TAX_HEAD}
              onClick={() => onToggleSort("tax")}
            />
            <TableSortHead
              label={logbookCopy.table.columns.valuePnl}
              active={sortBy === "amountEur"}
              desc={sortDesc}
              align="right"
              className={LOGBOOK_COL_VALUE_HEAD}
              onClick={() => onToggleSort("amountEur")}
            />
            <TableSortHead
              label={logbookCopy.table.columns.account}
              active={sortBy === "accountName"}
              desc={sortDesc}
              className={LOGBOOK_COL_ACCOUNT_HEAD}
              onClick={() => onToggleSort("accountName")}
            />
          </TableRow>
        </TableHeader>
        <TableBody>
          {pageRows.length === 0 ? (
            <TableRow>
              <TableCell
                colSpan={LOGBOOK_TABLE_COLUMN_COUNT}
                className="py-10 text-center text-sm text-muted-foreground"
              >
                {logbookCopy.table.emptyNoMatch}
              </TableCell>
            </TableRow>
          ) : groupByTicker ? (
            groupedSegments.map((segment) => {
              if (segment.kind === "header") {
                return (
                  <LogbookSymbolHeaderRow
                    key={`header-${segment.symbol}-${segment.continued ? "cont" : "start"}`}
                    totals={segment.totals}
                    continued={segment.continued}
                    instrumentBySymbol={instrumentBySymbol}
                    onConfigureFeed={onConfigureFeed}
                  />
                );
              }
              if (segment.kind === "symbol_footer") {
                return (
                  <LogbookSymbolSubtotalRows
                    key={`footer-${segment.symbol}`}
                    totals={segment.totals}
                    complete={segment.complete}
                  />
                );
              }
              const selected = selectedIds.has(segment.row.id);
              return (
                <LogbookTableDataRow
                  key={segment.row.id}
                  row={segment.row}
                  selected={selected}
                  loading={loading}
                  instrumentBySymbol={instrumentBySymbol}
                  onConfigureFeed={onConfigureFeed}
                  onEditRow={onEditRow}
                  onToggleRow={onToggleRow}
                  onAccountFilter={onAccountFilter}
                  highlightTransactionId={highlightTransactionId}
                  editTransactionAria={logbookCopy.table.aria.editTransaction}
                  selectTransactionAria={
                    logbookCopy.table.aria.selectTransaction
                  }
                  formatLocale={formatLocale}
                  tradeValueLabel={logbookCopy.table.columns.tradeValue}
                  realizedLabel={logbookCopy.table.columns.realizedPnl}
                  baseCurrency={baseCurrency}
                  hasNotesLabel={notesHint}
                  importedLabel={importedHint}
                  manualLabel={manualHint}
                />
              );
            })
          ) : (
            pageRows.map((row) => {
              const selected = selectedIds.has(row.id);
              return (
                <LogbookTableDataRow
                  key={row.id}
                  row={row}
                  selected={selected}
                  loading={loading}
                  instrumentBySymbol={instrumentBySymbol}
                  onConfigureFeed={onConfigureFeed}
                  onEditRow={onEditRow}
                  onToggleRow={onToggleRow}
                  onAccountFilter={onAccountFilter}
                  highlightTransactionId={highlightTransactionId}
                  editTransactionAria={logbookCopy.table.aria.editTransaction}
                  selectTransactionAria={
                    logbookCopy.table.aria.selectTransaction
                  }
                  formatLocale={formatLocale}
                  tradeValueLabel={logbookCopy.table.columns.tradeValue}
                  realizedLabel={logbookCopy.table.columns.realizedPnl}
                  baseCurrency={baseCurrency}
                  hasNotesLabel={notesHint}
                  importedLabel={importedHint}
                  manualLabel={manualHint}
                />
              );
            })
          )}
        </TableBody>
        {!hideFooter && totalCount > 0 ? (
          <TableFooter>
            {filterTotals.byType.map((typeTotals) => (
              <TableRow
                key={typeTotals.transactionType}
                className="border-t border-border/50 bg-[var(--fleet-surface)]/60 hover:bg-[var(--fleet-surface)]/60"
              >
                <TableCell />
                <TableCell colSpan={4} className="text-xs text-foreground">
                  <div className="flex items-center gap-2">
                    <TransactionBadge
                      type={typeTotals.transactionType}
                      label={logbookCopy.typeFilterLabel(
                        typeTotals.transactionType,
                      )}
                      showIcon={false}
                    />
                    <span className="font-mono tabular-nums text-muted-foreground">
                      {typeTotals.count.toLocaleString(
                        numberFormatLocale(formatLocale),
                      )}
                    </span>
                  </div>
                </TableCell>
                <TableCell className="text-right font-mono text-sm tabular-nums text-muted-foreground">
                  {showFilterQuantity
                    ? formatLogbookTypeTotalsQuantity(
                        typeTotals.transactionType,
                        typeTotals.totalQuantity,
                        typeTotals.quantityCurrencies,
                        formatLocale,
                        typeTotals.quantityUnit,
                        typeTotals.quantityByCurrency,
                      )
                    : "—"}
                </TableCell>
                <TableCell className={LOGBOOK_COL_PRICE} />
                <TableCell
                  className={cn(
                    "text-right font-mono text-sm tabular-nums text-muted-foreground",
                    LOGBOOK_COL_FEE_TAX,
                  )}
                >
                  <FormattedAmount
                    text={formatLogbookNativeMoneyTotal(
                      typeTotals.totalFee,
                      typeTotals.quantityCurrencies,
                      formatLocale,
                    )}
                  />
                </TableCell>
                <TableCell
                  className={cn(
                    "text-right font-mono text-sm tabular-nums text-muted-foreground",
                    LOGBOOK_COL_FEE_TAX,
                  )}
                >
                  <FormattedAmount
                    text={formatLogbookNativeMoneyTotal(
                      typeTotals.totalTax,
                      typeTotals.quantityCurrencies,
                      formatLocale,
                    )}
                  />
                </TableCell>
                <TableCell
                  className={cn(
                    "text-right font-mono text-sm tabular-nums",
                    logbookEurClass(typeTotals.totalAmountEur),
                    LOGBOOK_COL_VALUE,
                  )}
                >
                  <FormattedAmount text={signed(typeTotals.totalAmountEur)} />
                </TableCell>
                <TableCell className={LOGBOOK_COL_ACCOUNT} />
              </TableRow>
            ))}
            <TableRow className="border-t border-[var(--captain-gold)]/15 bg-[var(--fleet-surface)] font-medium hover:bg-[var(--fleet-surface)]">
              <TableCell />
              <TableCell
                colSpan={4}
                className="text-xs font-semibold text-foreground"
              >
                {logbookCopy.table.total(totalCount, formatLocale)}
              </TableCell>
              <TableCell className="text-right font-mono text-sm tabular-nums">
                {showFilterQuantity ? (
                  <FormattedAmount
                    text={formatLogbookFilterTotalsQuantity(
                      filterTotals.totalQuantity,
                      {
                        quantityCurrencies: filterTotals.quantityCurrencies,
                        quantityUnit: filterTotals.quantityUnit,
                        quantityByCurrency: filterTotals.quantityByCurrency,
                        formatLocale,
                      },
                    )}
                  />
                ) : (
                  "—"
                )}
              </TableCell>
              <TableCell className={LOGBOOK_COL_PRICE} />
              <TableCell
                className={cn(
                  "text-right font-mono text-sm tabular-nums text-muted-foreground",
                  LOGBOOK_COL_FEE_TAX,
                )}
              >
                <FormattedAmount
                  text={formatLogbookNativeMoneyTotal(
                    filterTotals.totalFee,
                    filterTotals.quantityCurrencies,
                    formatLocale,
                  )}
                />
              </TableCell>
              <TableCell
                className={cn(
                  "text-right font-mono text-sm tabular-nums text-muted-foreground",
                  LOGBOOK_COL_FEE_TAX,
                )}
              >
                <FormattedAmount
                  text={formatLogbookNativeMoneyTotal(
                    filterTotals.totalTax,
                    filterTotals.quantityCurrencies,
                    formatLocale,
                  )}
                />
              </TableCell>
              <TableCell
                className={cn(
                  "text-right font-mono text-sm font-semibold tabular-nums",
                  showFilterNetAmount
                    ? logbookEurClass(filterTotals.totalAmountEur)
                    : "text-muted-foreground",
                  LOGBOOK_COL_VALUE,
                )}
              >
                {showFilterNetAmount ? (
                  <FormattedAmount text={signed(filterTotals.totalAmountEur)} />
                ) : (
                  "—"
                )}
              </TableCell>
              <TableCell className={LOGBOOK_COL_ACCOUNT} />
            </TableRow>
          </TableFooter>
        ) : null}
      </Table>
    </div>
  );
}

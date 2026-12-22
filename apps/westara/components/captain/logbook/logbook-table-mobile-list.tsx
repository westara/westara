"use client";

import { useEffect, useRef } from "react";

import { LogbookFilteredEmpty } from "@/components/captain/logbook-filtered-empty";
import {
  LogbookSymbolMobileGroupHeader,
  LogbookSymbolMobileSubtotals,
} from "@/components/captain/logbook-symbol-group-ui";
import {
  LogbookAccountFilterButton,
  LogbookActivityTypeBadge,
  LogbookFeedStatusBadge,
  LogbookRowMetaIcons,
  LogbookTickerLink,
} from "@/components/captain/logbook-table-ui";
import { MobileListCard } from "@/components/captain/mobile-list-card";
import {
  FormattedAmount,
  FormattedDate,
} from "@/components/ui/formatted-amount";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useLogbookCopy } from "@/hooks/use-logbook-copy";
import {
  formatDate,
  formatPrice,
  formatQtyCompact,
  formatSignedPct,
} from "@/lib/captain/core/formatters";
import { normalizeCurrencyCode } from "@/lib/captain/fx/fx-shared";
import type { UserInstrumentRow } from "@/lib/captain/pricing/instrument-shared";
import {
  logbookMobileAmountClass,
  logbookMobileAmountTone,
  logbookMobileRealizedClass,
} from "@/lib/captain/reports/logbook-mobile-row-shared";
import {
  logbookRealizedPrimaryEur,
  logbookRealizedPrimaryPct,
  logbookRowShowsRealizedPnl,
} from "@/lib/captain/reports/logbook-realized-shared";
import {
  type LogbookRow,
  type LogbookSymbolTotals,
  logbookRowDisplayName,
  logbookRowIsBtcWatchReconcile,
} from "@/lib/captain/reports/logbook-shared";
import {
  LOGBOOK_TRANSACTION_DATA_ATTR,
  resolveLogbookOpeningProvenance,
} from "@/lib/captain/reports/logbook-table-shared";
import { resolveLogbookDisplayPrice } from "@/lib/captain/reports/logbook-unit-price-shared";
import { cn } from "@/lib/utils";

const LONG_PRESS_MS = 450;

type LogbookAccount = {
  id: string;
  name: string;
  color: string | null;
};

type LogbookGroupedMobileBlock = {
  symbol: string;
  continued: boolean;
  complete: boolean;
  totals: LogbookSymbolTotals;
  rows: LogbookRow[];
};

type LogbookTableMobileListProps = {
  pageRows: LogbookRow[];
  selectedIds: Set<string>;
  /** Checkboxes stay hidden until a long-press or the overflow action. */
  selectMode?: boolean;
  onEnterSelectMode?: (id: string) => void;
  loading: boolean;
  instrumentBySymbol: Map<string, UserInstrumentRow>;
  onConfigureFeed?: (instrument: UserInstrumentRow) => void;
  onEditRow: (row: LogbookRow) => void;
  onToggleRow: (id: string) => void;
  onAccountFilter: (accountId: string) => void;
  accountFilters: string[];
  filterAccounts: LogbookAccount[];
  hasActiveFilters: boolean;
  onAddTransaction?: () => void;
  onClearFilters?: () => void;
  groupByTicker?: boolean;
  groupedBlocks?: LogbookGroupedMobileBlock[];
  highlightTransactionId?: string | null;
  baseCurrency?: string;
};

export function LogbookTableMobileList({
  pageRows,
  selectedIds,
  selectMode = false,
  onEnterSelectMode,
  loading,
  instrumentBySymbol,
  onConfigureFeed,
  onEditRow,
  onToggleRow,
  onAccountFilter,
  accountFilters,
  filterAccounts,
  hasActiveFilters,
  onAddTransaction,
  onClearFilters,
  groupByTicker = false,
  groupedBlocks = [],
  highlightTransactionId = null,
}: LogbookTableMobileListProps) {
  const logbookCopy = useLogbookCopy();
  const { formatLocale, signed } = useFormatBaseMoney();

  const renderRowCard = (row: LogbookRow) => (
    <LogbookMobileRowCard
      row={row}
      selected={selectedIds.has(row.id)}
      highlighted={highlightTransactionId === row.id}
      selectMode={selectMode}
      onEnterSelectMode={onEnterSelectMode}
      instrumentBySymbol={instrumentBySymbol}
      onConfigureFeed={onConfigureFeed}
      onEditRow={onEditRow}
      onToggleRow={onToggleRow}
      onAccountFilter={onAccountFilter}
      formatLocale={formatLocale}
      signedAmount={signed(row.amountEur)}
      logbookCopy={logbookCopy}
    />
  );

  return (
    <ul
      className="captain-mobile-only fleet-stagger space-y-1.5"
      aria-label={logbookCopy.table.aria.transactionsList}
      aria-busy={loading}
    >
      {pageRows.length === 0 ? (
        <li>
          <LogbookFilteredEmpty
            accountFilters={accountFilters}
            filterAccounts={filterAccounts}
            hasActiveFilters={hasActiveFilters}
            onAddTransaction={onAddTransaction}
            onClearFilters={onClearFilters}
          />
        </li>
      ) : groupByTicker ? (
        groupedBlocks.map((block) => (
          <li key={`group-${block.symbol}`}>
            <div className="overflow-hidden rounded-xl border border-border/60">
              <LogbookSymbolMobileGroupHeader
                totals={block.totals}
                continued={block.continued}
                instrumentBySymbol={instrumentBySymbol}
                onConfigureFeed={onConfigureFeed}
              />
              <ul className="space-y-1.5 p-1.5">
                {block.rows.map((row) => (
                  <li key={row.id}>{renderRowCard(row)}</li>
                ))}
              </ul>
              <LogbookSymbolMobileSubtotals
                totals={block.totals}
                complete={block.complete}
              />
            </div>
          </li>
        ))
      ) : (
        pageRows.map((row) => <li key={row.id}>{renderRowCard(row)}</li>)
      )}
    </ul>
  );
}

type LogbookCopy = ReturnType<typeof useLogbookCopy>;

function LogbookMobileRowCard({
  row,
  selected,
  highlighted,
  selectMode,
  onEnterSelectMode,
  instrumentBySymbol,
  onConfigureFeed,
  onEditRow,
  onToggleRow,
  onAccountFilter,
  formatLocale,
  signedAmount,
  logbookCopy,
}: {
  row: LogbookRow;
  selected: boolean;
  highlighted: boolean;
  selectMode: boolean;
  onEnterSelectMode?: (id: string) => void;
  instrumentBySymbol: Map<string, UserInstrumentRow>;
  onConfigureFeed?: (instrument: UserInstrumentRow) => void;
  onEditRow: (row: LogbookRow) => void;
  onToggleRow: (id: string) => void;
  onAccountFilter: (accountId: string) => void;
  formatLocale: string;
  signedAmount: string;
  logbookCopy: LogbookCopy;
}) {
  const pressTimer = useRef<number | null>(null);
  const suppressClick = useRef(false);
  const pressOrigin = useRef<{ x: number; y: number } | null>(null);

  useEffect(
    () => () => {
      if (pressTimer.current != null) window.clearTimeout(pressTimer.current);
    },
    [],
  );

  const clearPress = () => {
    if (pressTimer.current != null) {
      window.clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
    pressOrigin.current = null;
  };

  const isAdjustment = logbookRowIsBtcWatchReconcile(row);
  const hasNotes = Boolean(row.notes?.trim());
  const openingProvenance = resolveLogbookOpeningProvenance({
    transactionType: row.transactionType,
    hasImportHash: row.hasImportHash,
  });
  const displayName = logbookRowDisplayName(
    row,
    logbookCopy.balanceAdjustmentName,
  );
  const showName = displayName !== "—";
  const tone = isAdjustment
    ? "muted"
    : logbookMobileAmountTone({
        transactionType: row.transactionType,
        amountEur: row.amountEur,
      });

  return (
    <MobileListCard
      {...{ [LOGBOOK_TRANSACTION_DATA_ATTR]: row.id }}
      className={cn(
        "px-3 py-2 shadow-none",
        selected && "ring-1 ring-[var(--captain-gold)]/35",
        highlighted && "fleet-mobile-card--highlighted",
      )}
      onPointerDown={(event) => {
        if (selectMode || event.button !== 0) return;
        suppressClick.current = false;
        pressOrigin.current = { x: event.clientX, y: event.clientY };
        pressTimer.current = window.setTimeout(() => {
          pressTimer.current = null;
          suppressClick.current = true;
          onEnterSelectMode?.(row.id);
        }, LONG_PRESS_MS);
      }}
      onPointerMove={(event) => {
        const origin = pressOrigin.current;
        if (!origin) return;
        const dx = event.clientX - origin.x;
        const dy = event.clientY - origin.y;
        if (dx * dx + dy * dy > 64) clearPress();
      }}
      onPointerUp={clearPress}
      onPointerCancel={clearPress}
      onContextMenu={(event) => {
        if (selectMode) return;
        event.preventDefault();
      }}
      onClick={() => {
        if (suppressClick.current) {
          suppressClick.current = false;
          return;
        }
        if (selectMode) {
          onToggleRow(row.id);
          return;
        }
        onEditRow(row);
      }}
    >
      <div className="flex items-start gap-2">
        {selectMode ? (
          <input
            type="checkbox"
            checked={selected}
            aria-label={logbookCopy.table.aria.selectTransaction(row.symbol)}
            className="mt-1 size-4 shrink-0 rounded border-border accent-[var(--captain-gold)]"
            onClick={(event) => event.stopPropagation()}
            onChange={() => onToggleRow(row.id)}
          />
        ) : null}
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <LogbookTickerLink
              symbol={row.symbol}
              name={row.name}
              instrumentBySymbol={instrumentBySymbol}
              onConfigureFeed={onConfigureFeed}
              tone="quiet"
              className="min-w-0 truncate text-base leading-none"
            />
            <LogbookFeedStatusBadge
              symbol={row.symbol}
              name={row.name}
              instrumentBySymbol={instrumentBySymbol}
              onConfigureFeed={onConfigureFeed}
            />
            <LogbookActivityTypeBadge
              row={row}
              snapshotLabel={logbookCopy.snapshotHolding}
              adjustmentLabel={logbookCopy.balanceAdjustment}
              typeLabel={logbookCopy.typeFilterLabel(row.transactionType)}
              help={logbookCopy.balanceAdjustmentHint}
              helpAria={logbookCopy.balanceAdjustmentHelpAria}
              tone="subtle"
              className="shrink-0"
            />
          </div>
          <p className="mt-0.5 flex min-w-0 items-center gap-1 captain-type-meta text-muted-foreground">
            {showName ? <span className="truncate">{displayName}</span> : null}
            {showName ? (
              <span aria-hidden className="text-muted-foreground/40">
                ·
              </span>
            ) : null}
            <time
              className="shrink-0 font-mono tabular-nums"
              dateTime={row.transactionDate}
            >
              <FormattedDate
                text={formatDate(row.transactionDate, formatLocale)}
              />
            </time>
            <LogbookAccountFilterButton
              accountId={row.accountId}
              accountName={row.accountName}
              accountType={row.accountType}
              onFilter={onAccountFilter}
              iconOnly
              className="captain-type-meta shrink-0 font-normal text-muted-foreground"
            />
            <LogbookRowMetaIcons
              openingProvenance={openingProvenance}
              hasNotes={hasNotes && !isAdjustment}
              importedLabel={logbookCopy.table.imported}
              manualLabel={logbookCopy.table.manual}
              hasNotesLabel={logbookCopy.table.hasNotes}
            />
          </p>
        </div>
        <LogbookMobileAmount
          row={row}
          formatLocale={formatLocale}
          signedAmount={signedAmount}
          toneClass={logbookMobileAmountClass(tone)}
          realizedLabel={logbookCopy.table.columns.realizedPnl}
        />
      </div>
    </MobileListCard>
  );
}

function LogbookMobileAmount({
  row,
  formatLocale,
  signedAmount,
  toneClass,
  realizedLabel,
}: {
  row: LogbookRow;
  formatLocale: string;
  signedAmount: string;
  toneClass: string;
  realizedLabel: string;
}) {
  const { signed } = useFormatBaseMoney();
  const price = resolveLogbookDisplayPrice(row);
  const tradeCcy = normalizeCurrencyCode(row.currency);
  const showQuote =
    price != null && Number.isFinite(row.quantity) && tradeCcy.length === 3;
  const isExit = logbookRowShowsRealizedPnl(
    row.transactionType,
    row.externalRef,
  );
  const realizedEur = isExit
    ? logbookRealizedPrimaryEur(row.realizedPnl)
    : null;
  const realizedPct = isExit
    ? logbookRealizedPrimaryPct(row.realizedPnl)
    : null;
  const pnlClass = logbookMobileRealizedClass(realizedEur);

  return (
    <div className="flex shrink-0 flex-col items-end gap-0.5">
      <span
        className={cn(
          "whitespace-nowrap font-mono text-base font-medium tabular-nums leading-none",
          toneClass,
        )}
      >
        <FormattedAmount text={signedAmount} />
      </span>
      {isExit ? (
        realizedEur != null ? (
          <span
            className={cn(
              "inline-flex items-baseline gap-1.5 whitespace-nowrap font-mono text-sm font-medium tabular-nums leading-tight",
              pnlClass,
            )}
            title={realizedLabel}
          >
            <FormattedAmount text={signed(realizedEur)} />
            {realizedPct != null ? (
              <span className="font-medium opacity-80">
                <FormattedAmount
                  text={formatSignedPct(realizedPct, formatLocale)}
                />
              </span>
            ) : null}
          </span>
        ) : (
          <span
            className="font-mono text-sm tabular-nums leading-tight text-muted-foreground"
            title={realizedLabel}
          >
            —
          </span>
        )
      ) : null}
      {showQuote ? (
        <span className="captain-type-meta font-mono tabular-nums leading-tight text-muted-foreground">
          {formatPrice(price, formatLocale, tradeCcy)}
          {" × "}
          {formatQtyCompact(row.quantity, formatLocale, 2)}
        </span>
      ) : null}
    </div>
  );
}

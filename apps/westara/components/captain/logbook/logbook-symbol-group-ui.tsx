"use client";

import {
  LOGBOOK_COL_ACCOUNT,
  LOGBOOK_COL_FEE_TAX,
  LOGBOOK_COL_PRICE,
  LOGBOOK_COL_VALUE,
  LogbookFeedStatusBadge,
  LogbookTickerLink,
} from "@/components/captain/logbook-table-ui";
import { Badge } from "@/components/ui/badge";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { TableCell, TableRow } from "@/components/ui/table";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useLogbookCopy } from "@/hooks/use-logbook-copy";
import type { UserInstrumentRow } from "@/lib/captain/pricing/instrument-shared";
import { formatLogbookNativeMoneyTotal } from "@/lib/captain/reports/logbook-native-money-shared";
import type { LogbookSymbolTotals } from "@/lib/captain/reports/logbook-shared";
import {
  formatLogbookSymbolTotalsQuantity,
  formatLogbookTypeTotalsQuantity,
  LOGBOOK_TABLE_COLUMN_COUNT,
  logbookEurClass,
  logbookTypeBadgeClass,
} from "@/lib/captain/reports/logbook-table-shared";
import { numberFormatLocale } from "@/lib/i18n/config";
import { cn } from "@/lib/utils";

type LogbookSymbolHeaderRowProps = {
  totals: LogbookSymbolTotals;
  continued: boolean;
  instrumentBySymbol: Map<string, UserInstrumentRow>;
  onConfigureFeed?: (instrument: UserInstrumentRow) => void;
  columnCount?: number;
};

export function LogbookSymbolHeaderRow({
  totals,
  continued,
  instrumentBySymbol,
  onConfigureFeed,
  columnCount = LOGBOOK_TABLE_COLUMN_COUNT,
}: LogbookSymbolHeaderRowProps) {
  const logbookCopy = useLogbookCopy();
  const { signedCompact, formatLocale } = useFormatBaseMoney();

  return (
    <TableRow className="border-t border-[var(--captain-gold)]/10 bg-[var(--fleet-surface)]/35 hover:bg-[var(--fleet-surface)]/35">
      <TableCell colSpan={columnCount} className="py-2.5">
        <div className="flex min-w-0 flex-wrap items-center gap-x-8 gap-y-1.5 border-l-[3px] border-[var(--captain-gold)] pl-3 sm:gap-x-10">
          <div className="flex min-w-0 items-center gap-2">
            <LogbookTickerLink
              symbol={totals.symbol}
              name={totals.name}
              instrumentBySymbol={instrumentBySymbol}
              onConfigureFeed={onConfigureFeed}
              className="shrink-0 font-[family-name:var(--font-captain-display)] text-sm font-semibold"
            />
            <LogbookFeedStatusBadge
              symbol={totals.symbol}
              name={totals.name}
              instrumentBySymbol={instrumentBySymbol}
              onConfigureFeed={onConfigureFeed}
            />
            {totals.name ? (
              <span className="min-w-0 truncate text-xs text-muted-foreground">
                {totals.name}
              </span>
            ) : null}
            {continued ? (
              <Badge
                variant="outline"
                className="captain-type-meta text-muted-foreground"
              >
                {logbookCopy.grouped.continued}
              </Badge>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-2 captain-type-meta font-mono tabular-nums text-muted-foreground/90">
            <span>
              {logbookCopy.summaryStrip.events(totals.count, formatLocale)}
            </span>
            <span className="text-border/80" aria-hidden>
              ·
            </span>
            <span
              className={cn(
                "font-medium",
                logbookEurClass(totals.totalAmountEur),
              )}
            >
              <FormattedAmount text={signedCompact(totals.totalAmountEur)} />
            </span>
          </div>
        </div>
      </TableCell>
    </TableRow>
  );
}

type LogbookSymbolSubtotalRowsProps = {
  totals: LogbookSymbolTotals;
  complete: boolean;
};

export function LogbookSymbolSubtotalRows({
  totals,
  complete,
}: LogbookSymbolSubtotalRowsProps) {
  const logbookCopy = useLogbookCopy();
  const { signed, formatLocale } = useFormatBaseMoney();

  if (!complete) return null;

  return (
    <>
      {totals.byType.map((typeTotals) => (
        <TableRow
          key={`${totals.symbol}-${typeTotals.transactionType}`}
          className="border-t border-border/40 bg-[var(--fleet-surface)]/25 hover:bg-[var(--fleet-surface)]/25"
          aria-label={logbookCopy.grouped.typeSubtotalAria(
            totals.symbol,
            logbookCopy.typeFilterLabel(typeTotals.transactionType),
            typeTotals.count,
            formatLocale,
          )}
        >
          <TableCell />
          <TableCell colSpan={4} className="text-xs text-foreground/90">
            <div className="flex items-center gap-2 pl-3">
              <Badge
                variant="outline"
                className={cn(
                  "text-xs capitalize",
                  logbookTypeBadgeClass(typeTotals.transactionType),
                )}
              >
                {logbookCopy.typeFilterLabel(typeTotals.transactionType)}
              </Badge>
              <span className="font-mono tabular-nums text-muted-foreground">
                {typeTotals.count.toLocaleString(
                  numberFormatLocale(formatLocale),
                )}
              </span>
            </div>
          </TableCell>
          <TableCell className="text-right font-mono text-sm tabular-nums text-muted-foreground">
            <FormattedAmount
              text={formatLogbookTypeTotalsQuantity(
                typeTotals.transactionType,
                typeTotals.totalQuantity,
                typeTotals.quantityCurrencies,
                formatLocale,
                typeTotals.quantityUnit,
                typeTotals.quantityByCurrency,
              )}
            />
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
      <TableRow
        className="border-t border-border/50 bg-[var(--fleet-surface)]/40 hover:bg-[var(--fleet-surface)]/40"
        aria-label={logbookCopy.grouped.netSubtotalAria(totals.symbol)}
      >
        <TableCell />
        <TableCell colSpan={4} className="text-xs font-medium text-foreground">
          <span className="pl-3">
            {logbookCopy.grouped.netSubtotal(
              totals.symbol,
              totals.count,
              formatLocale,
            )}
          </span>
        </TableCell>
        <TableCell className="text-right font-mono text-sm tabular-nums">
          <FormattedAmount
            text={formatLogbookSymbolTotalsQuantity(
              totals.symbol,
              totals.totalQuantity,
              formatLocale,
            )}
          />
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
              totals.totalFee,
              totals.byType.flatMap((entry) => entry.quantityCurrencies),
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
              totals.totalTax,
              totals.byType.flatMap((entry) => entry.quantityCurrencies),
              formatLocale,
            )}
          />
        </TableCell>
        <TableCell
          className={cn(
            "text-right font-mono text-sm font-medium tabular-nums",
            logbookEurClass(totals.totalAmountEur),
            LOGBOOK_COL_VALUE,
          )}
        >
          <FormattedAmount text={signed(totals.totalAmountEur)} />
        </TableCell>
        <TableCell className={LOGBOOK_COL_ACCOUNT} />
      </TableRow>
    </>
  );
}

type LogbookSymbolMobileGroupHeaderProps = {
  totals: LogbookSymbolTotals;
  continued: boolean;
  instrumentBySymbol: Map<string, UserInstrumentRow>;
  onConfigureFeed?: (instrument: UserInstrumentRow) => void;
};

export function LogbookSymbolMobileGroupHeader({
  totals,
  continued,
  instrumentBySymbol,
  onConfigureFeed,
}: LogbookSymbolMobileGroupHeaderProps) {
  const logbookCopy = useLogbookCopy();
  const { signedCompact, formatLocale } = useFormatBaseMoney();

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-6 gap-y-1 border-b border-border/50 px-3 py-2.5 sm:gap-x-8">
      <div className="flex min-w-0 items-center gap-2 border-l-[3px] border-[var(--captain-gold)] pl-2.5">
        <LogbookTickerLink
          symbol={totals.symbol}
          name={totals.name}
          instrumentBySymbol={instrumentBySymbol}
          onConfigureFeed={onConfigureFeed}
          className="shrink-0 font-[family-name:var(--font-captain-display)] text-sm font-semibold"
        />
        <LogbookFeedStatusBadge
          symbol={totals.symbol}
          name={totals.name}
          instrumentBySymbol={instrumentBySymbol}
          onConfigureFeed={onConfigureFeed}
        />
        {continued ? (
          <Badge
            variant="outline"
            className="captain-type-meta text-muted-foreground"
          >
            {logbookCopy.grouped.continued}
          </Badge>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-2 captain-type-meta font-mono tabular-nums text-muted-foreground/90">
        <span>
          {logbookCopy.summaryStrip.events(totals.count, formatLocale)}
        </span>
        <span className="text-border/80" aria-hidden>
          ·
        </span>
        <span
          className={cn("font-medium", logbookEurClass(totals.totalAmountEur))}
        >
          <FormattedAmount text={signedCompact(totals.totalAmountEur)} />
        </span>
      </div>
    </div>
  );
}

type LogbookSymbolMobileSubtotalsProps = {
  totals: LogbookSymbolTotals;
  complete: boolean;
};

export function LogbookSymbolMobileSubtotals({
  totals,
  complete,
}: LogbookSymbolMobileSubtotalsProps) {
  const logbookCopy = useLogbookCopy();
  const { signedCompact, formatLocale } = useFormatBaseMoney();

  if (!complete) return null;

  return (
    <div className="space-y-1.5 border-t border-border/50 bg-[var(--fleet-surface)]/30 px-3 py-2.5">
      {totals.byType.map((typeTotals) => (
        <div
          key={`${totals.symbol}-${typeTotals.transactionType}`}
          className="flex items-center justify-between gap-2 text-xs"
        >
          <div className="flex items-center gap-2">
            <Badge
              variant="outline"
              className={cn(
                "text-xs capitalize",
                logbookTypeBadgeClass(typeTotals.transactionType),
              )}
            >
              {logbookCopy.typeFilterLabel(typeTotals.transactionType)}
            </Badge>
            <span className="font-mono tabular-nums text-muted-foreground">
              {typeTotals.count.toLocaleString(
                numberFormatLocale(formatLocale),
              )}
            </span>
          </div>
          <span
            className={cn(
              "font-mono tabular-nums",
              logbookEurClass(typeTotals.totalAmountEur),
            )}
          >
            <FormattedAmount text={signedCompact(typeTotals.totalAmountEur)} />
          </span>
        </div>
      ))}
      <div className="flex items-center justify-between gap-2 border-t border-border/40 pt-2 text-xs font-medium">
        <span className="text-muted-foreground">
          {logbookCopy.grouped.netSubtotal(
            totals.symbol,
            totals.count,
            formatLocale,
          )}
        </span>
        <span
          className={cn(
            "font-mono tabular-nums",
            logbookEurClass(totals.totalAmountEur),
          )}
        >
          <FormattedAmount text={signedCompact(totals.totalAmountEur)} />
        </span>
      </div>
    </div>
  );
}

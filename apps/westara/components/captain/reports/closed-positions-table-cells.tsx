"use client";

import Link from "next/link";
import { useState } from "react";
import { AccountTypeGlyph } from "@/components/captain/accounts/account-type-mark";
import {
  MobileListCard,
  MobileStat,
} from "@/components/captain/mobile-list-card";
import { PnlBarCell } from "@/components/captain/pnl-bar-cell";
import {
  FormattedAmount,
  FormattedDate,
  FormattedNumericText,
} from "@/components/ui/formatted-amount";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useReportsCopy } from "@/hooks/use-reports-copy";
import { captainCoinTicker } from "@/lib/captain/bridge/treasury-shared";
import {
  formatDate,
  formatPctValue,
  formatQty,
  formatSignedPct,
} from "@/lib/captain/core/formatters";
import type { ClosedPositionRow } from "@/lib/captain/reports/closed-positions-shared";
import type {
  ClosedSortKey,
  ClosedTableColumnId,
} from "@/lib/captain/reports/closed-table-shared";
import { buildLogbookFilterHref } from "@/lib/captain/reports/logbook-table-shared";
import {
  REPORTS_MOBILE_ITEM_CLASS,
  REPORTS_MOBILE_ROW_CLASS,
} from "@/lib/captain/reports/reports-ui-shared";
import { cn } from "@/lib/utils";

export function pnlClass(value: number | null | undefined) {
  if (value == null || value === 0) return undefined;
  return value > 0
    ? "text-[var(--captain-gold)]"
    : "text-[var(--captain-crimson)]";
}

export function sortValue(
  row: ClosedPositionRow,
  key: ClosedSortKey,
): number | string {
  switch (key) {
    case "name":
      return row.name ?? row.symbol;
    case "symbol":
      return row.symbol;
    case "accountName":
      return row.accountName;
    case "sharesTotal":
      return row.sharesTotal;
    case "realizedPnl":
      return row.realizedPnl ?? 0;
    case "realizedPct":
      return row.realizedPct ?? 0;
    case "netPnlEur":
      return row.netPnlEur;
    case "dividendsNetEur":
      return row.dividendsNetEur;
    case "costBasis":
      return row.costBasis ?? 0;
    case "feesTotal":
      return row.feesTotal;
    case "tradeTaxTotal":
      return row.tradeTaxTotal;
    case "holdingDays":
      return row.holdingDays ?? 0;
    default:
      return row.closeDate;
  }
}

export function columnSortKey(
  column: ClosedTableColumnId,
): ClosedSortKey | null {
  switch (column) {
    case "holding":
      return "name";
    case "symbol":
      return "symbol";
    case "account":
      return "accountName";
    case "closeDate":
      return "closeDate";
    case "sharesTotal":
      return "sharesTotal";
    case "costBasis":
      return "costBasis";
    case "feesTotal":
      return "feesTotal";
    case "tradeTaxTotal":
      return "tradeTaxTotal";
    case "grossPnl":
      return "realizedPnl";
    case "grossPnlPct":
      return "realizedPct";
    case "netPnl":
      return "netPnlEur";
    case "dividendsNet":
      return "dividendsNetEur";
    case "holdingDays":
      return "holdingDays";
    default:
      return null;
  }
}

function closedLogbookHref(row: ClosedPositionRow): string {
  return buildLogbookFilterHref({
    accountFilters: [row.accountId],
    query: row.symbol,
  });
}

/** Distinct name for two-line holding display; otherwise ticker alone. */
function closedHoldingPrimary(row: ClosedPositionRow): {
  primary: string;
  showSymbolSubline: boolean;
} {
  const symbol = row.symbol.trim();
  const name = row.name?.trim() || null;
  if (!name || name.toLocaleLowerCase() === symbol.toLocaleLowerCase()) {
    return { primary: symbol || row.symbol, showSymbolSubline: false };
  }
  return { primary: name, showSymbolSubline: true };
}

/**
 * Single focusable deep link into logbook for a closed holding.
 * Subline ticker is decorative when name is distinct (aria-label carries full context).
 */
function ClosedHoldingLogbookLink({
  row,
  logbookAria,
  primaryClassName,
}: {
  row: ClosedPositionRow;
  logbookAria: string;
  /** Primary line text weight/size. */
  primaryClassName: string;
}) {
  const href = closedLogbookHref(row);
  const { primary, showSymbolSubline } = closedHoldingPrimary(row);

  return (
    <Link
      href={href}
      className="group block min-w-0 underline-offset-2 hover:text-[var(--captain-gold)]"
      aria-label={logbookAria}
    >
      <span
        className={cn(
          "block truncate leading-tight group-hover:underline",
          primaryClassName,
          showSymbolSubline
            ? "text-foreground"
            : "font-mono text-[var(--captain-gold)]",
        )}
      >
        {primary}
      </span>
      {showSymbolSubline ? (
        <span
          className="block font-mono text-sm text-[var(--captain-gold)] group-hover:underline"
          aria-hidden
        >
          {captainCoinTicker(row.symbol)}
        </span>
      ) : null}
    </Link>
  );
}

function HoldingCell({
  row,
  logbookAria,
}: {
  row: ClosedPositionRow;
  logbookAria: string;
}) {
  return (
    <div className="min-w-[9.5rem] max-w-[12rem]">
      <ClosedHoldingLogbookLink
        row={row}
        logbookAria={logbookAria}
        primaryClassName="text-sm font-medium"
      />
    </div>
  );
}

export function ClosedMobileCard({
  row,
  onViewPath,
}: {
  row: ClosedPositionRow;
  onViewPath: (row: ClosedPositionRow) => void;
}) {
  const copy = useReportsCopy();
  const { money, signed } = useFormatBaseMoney();
  const [expanded, setExpanded] = useState(false);
  const { primary } = closedHoldingPrimary(row);
  const logbookAria = copy.closed.logbookAria(
    row.name ?? row.symbol,
    row.symbol,
  );

  return (
    <MobileListCard className={REPORTS_MOBILE_ITEM_CLASS}>
      <button
        type="button"
        onClick={() => setExpanded((open) => !open)}
        className={REPORTS_MOBILE_ROW_CLASS}
        aria-expanded={expanded}
      >
        <span className="flex items-baseline gap-2">
          <span className="min-w-0 truncate text-base font-semibold text-foreground">
            {primary}
          </span>
          <span
            className={cn(
              "ml-auto shrink-0 whitespace-nowrap font-mono text-base font-medium tabular-nums",
              pnlClass(row.netPnlEur),
            )}
          >
            <FormattedAmount text={signed(row.netPnlEur)} />
          </span>
        </span>
        <span className="captain-type-meta mt-0.5 block text-pretty text-muted-foreground">
          <FormattedNumericText
            text={copy.common.closedOn(formatDate(row.closeDate))}
          />
          {" · "}
          {row.accountName}
          {" · "}
          {copy.closed.mobile.shares}{" "}
          <span className="font-mono tabular-nums">
            <FormattedNumericText text={formatQty(row.sharesTotal)} />
          </span>
          {" · "}
          <span className="font-mono tabular-nums">
            <FormattedNumericText text={formatSignedPct(row.realizedPct)} />
          </span>
        </span>
      </button>
      {expanded ? (
        <div className="grid grid-cols-2 gap-2 border-t border-border/40 px-3 py-2">
          <Link
            href={closedLogbookHref(row)}
            aria-label={logbookAria}
            className="col-span-2 captain-type-meta text-foreground underline-offset-2 hover:underline"
          >
            {primary}
          </Link>
          <MobileStat
            label={copy.closed.mobile.avgCostPerShare}
            value={money(row.avgCostPerShare ?? 0)}
          />
          <MobileStat
            label={copy.closed.mobile.sellPerShare}
            value={money(row.avgSellPricePerShare ?? 0)}
            align="right"
          />
          <MobileStat
            label={copy.closed.mobile.costBasis}
            value={money(row.costBasis ?? 0)}
          />
          <MobileStat
            label={copy.closed.mobile.grossClosed}
            value={money(row.proceeds ?? 0)}
            align="right"
          />
          <MobileStat
            label={copy.closed.mobile.fees}
            value={money(row.feesTotal)}
          />
          <MobileStat
            label={copy.closed.mobile.tradeTax}
            value={money(row.tradeTaxTotal)}
            align="right"
          />
          <MobileStat
            label={copy.closed.mobile.divNet}
            value={money(row.dividendsNetEur)}
          />
          <MobileStat
            label={copy.closed.mobile.divPct}
            value={formatPctValue(row.dividendYieldPct)}
            align="right"
          />
          <div className="col-span-2">
            <MobileStat
              label={copy.closed.mobile.days}
              value={row.holdingDays ?? "—"}
            />
          </div>
          <button
            type="button"
            className="captain-touch col-span-2 mt-1 flex min-h-11 items-center text-left captain-type-meta text-foreground underline-offset-2 hover:underline"
            aria-label={copy.closed.chart.viewPathAria(
              row.name?.trim() || row.symbol,
            )}
            onClick={() => onViewPath(row)}
          >
            {copy.closed.chart.viewPath}
          </button>
        </div>
      ) : null}
    </MobileListCard>
  );
}

export function renderDataCell(
  column: ClosedTableColumnId,
  row: ClosedPositionRow,
  opts: {
    maxGrossPnlAbs: number;
    maxNetPnlAbs: number;
    pnlBarsEnabled: boolean;
    pnlBarLabels: { realized: string; net: string };
    logbookAria: string;
    /** When holding column is shown, symbol is plain text (one deep link per row). */
    holdingColumnVisible: boolean;
    money: (value: number, precise?: boolean) => string;
    signed: (value: number | null | undefined) => string;
  },
) {
  const { money, signed } = opts;
  switch (column) {
    case "holding":
      return <HoldingCell row={row} logbookAria={opts.logbookAria} />;
    case "symbol":
      // Holding already deep-links; only link symbol when holding is off the grid.
      if (opts.holdingColumnVisible) {
        return (
          <span className="font-mono text-sm font-medium tabular-nums text-muted-foreground">
            {captainCoinTicker(row.symbol)}
          </span>
        );
      }
      return (
        <Link
          href={closedLogbookHref(row)}
          className="font-mono text-sm font-medium text-[var(--captain-gold)] underline-offset-2 hover:underline"
          aria-label={opts.logbookAria}
        >
          {captainCoinTicker(row.symbol)}
        </Link>
      );
    case "account":
      return (
        <div className="flex min-w-0 items-center gap-2">
          <AccountTypeGlyph type={row.accountType} />
          <span className="truncate text-sm">{row.accountName}</span>
        </div>
      );
    case "closeDate":
      return (
        <span className="whitespace-nowrap font-mono text-sm tabular-nums">
          <FormattedDate text={formatDate(row.closeDate)} />
        </span>
      );
    case "sharesTotal":
      return (
        <span className="font-mono text-sm tabular-nums">
          <FormattedAmount text={formatQty(row.sharesTotal)} />
        </span>
      );
    case "avgCostPerShare":
    case "avgSellPricePerShare":
      return (
        <span className="font-mono text-sm tabular-nums text-muted-foreground">
          <FormattedAmount
            text={money(
              (column === "avgCostPerShare"
                ? row.avgCostPerShare
                : row.avgSellPricePerShare) ?? 0,
            )}
          />
        </span>
      );
    case "pnlPerShare":
      return (
        <span
          className={cn(
            "font-mono text-sm tabular-nums",
            pnlClass(row.pnlPerShare),
          )}
        >
          <FormattedAmount text={signed(row.pnlPerShare)} />
        </span>
      );
    case "costBasis":
    case "feesTotal":
    case "tradeTaxTotal":
    case "grossProceeds":
      return (
        <span className="font-mono text-sm tabular-nums text-muted-foreground">
          <FormattedAmount
            text={
              column === "costBasis" || column === "grossProceeds"
                ? money(
                    (column === "costBasis" ? row.costBasis : row.proceeds) ??
                      0,
                  )
                : money(
                    column === "feesTotal" ? row.feesTotal : row.tradeTaxTotal,
                  )
            }
          />
        </span>
      );
    case "grossPnl":
      return (
        <PnlBarCell
          value={row.realizedPnl}
          maxAbs={opts.maxGrossPnlAbs}
          enabled={opts.pnlBarsEnabled}
          label={opts.pnlBarLabels.realized}
        />
      );
    case "grossPnlPct":
      return (
        <span
          className={cn(
            "font-mono text-sm tabular-nums",
            pnlClass(row.realizedPct),
          )}
        >
          <FormattedAmount text={formatSignedPct(row.realizedPct)} />
        </span>
      );
    case "netPnl":
      return (
        <PnlBarCell
          value={row.netPnlEur}
          maxAbs={opts.maxNetPnlAbs}
          enabled={opts.pnlBarsEnabled}
          label={opts.pnlBarLabels.net}
        />
      );
    case "dividendsNet":
      return (
        <span className="font-mono text-sm tabular-nums text-[var(--captain-gold)]">
          <FormattedAmount text={money(row.dividendsNetEur)} />
        </span>
      );
    case "dividendTax":
      return (
        <span className="font-mono text-sm tabular-nums text-muted-foreground">
          {row.dividendTaxTotal > 0 ? (
            <FormattedAmount text={money(row.dividendTaxTotal)} />
          ) : (
            "—"
          )}
        </span>
      );
    case "dividendYieldPct":
      return (
        <span className="font-mono text-sm tabular-nums text-muted-foreground">
          <FormattedAmount text={formatPctValue(row.dividendYieldPct)} />
        </span>
      );
    case "holdingDays":
      return (
        <span className="font-mono text-sm tabular-nums text-muted-foreground">
          {row.holdingDays ?? "—"}
        </span>
      );
    default:
      return null;
  }
}

export function isNumericColumn(column: ClosedTableColumnId) {
  return column !== "holding" && column !== "symbol" && column !== "account";
}

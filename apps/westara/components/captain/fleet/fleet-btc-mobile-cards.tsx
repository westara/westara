"use client";

import { ChevronRight } from "lucide-react";

import { AccountConnectedIconMark } from "@/components/captain/account-connection-badge";
import { FleetCfdMark } from "@/components/captain/fleet/fleet-cfd-mark";
import { FleetDayChangeCell } from "@/components/captain/fleet/fleet-day-change-cell";
import { HoldingLogo } from "@/components/captain/holdings/holding-logo";
import { MarketValueFxCell } from "@/components/captain/market-value-fx-cell";
import { Badge } from "@/components/ui/badge";
import {
  FormattedAmount,
  FormattedNumericText,
} from "@/components/ui/formatted-amount";
import { useFleetCopy } from "@/hooks/use-fleet-copy";

import { formatPctValue, formatQty } from "@/lib/captain/core/formatters";
import {
  FLEET_ROW_DATA_ATTR,
  fleetPositionKey,
} from "@/lib/captain/fleet/fleet-reconcile-shared";
import {
  type FleetRow,
  fleetBitcoinCoinTitle,
  fleetPositionTitle,
} from "@/lib/captain/fleet/fleet-shared";
import {
  FLEET_EMPTY_CALM_CLASS,
  FLEET_ROW_HIGHLIGHTED_CLASS,
} from "@/lib/captain/fleet/fleet-ui-shared";
import { normalizeFleetCurrency } from "@/lib/captain/fleet/market-value-fx-shared";
import { cn } from "@/lib/utils";

type FleetBtcMobileCardsProps = {
  rows: FleetRow[];
  baseCurrency: string;
  fxAsOf?: string | null;
  fxStale?: boolean;
  /** From `/fleet?highlight=BTC` — same row chrome as equities mobile. */
  highlightSymbol?: string;
  /** Hide the day cell when every row has no day move. */
  hideDayChange?: boolean;
  onSelect: (row: FleetRow) => void;
};

function feedBadgeClass(status: FleetRow["priceFeedStatus"]): string {
  switch (status) {
    case "live":
      return "border-emerald-500/30 text-emerald-700 dark:text-emerald-300";
    case "delayed":
      return "border-sky-500/30 text-sky-700 dark:text-sky-300";
    case "stale":
      return "border-amber-500/30 text-amber-700 dark:text-amber-400";
    case "unresolved":
      return "border-amber-500/40 text-amber-700 dark:text-amber-400";
    default:
      return "text-muted-foreground";
  }
}

/**
 * Mobile BTC rows — same list chrome as cash/equities.
 * BTC-first identity · Wert and 24h at 16px · weight and quantity under them.
 */
export function FleetBtcMobileCards({
  rows,
  baseCurrency,
  fxAsOf,
  fxStale = false,
  highlightSymbol,
  hideDayChange = false,
  onSelect,
}: FleetBtcMobileCardsProps) {
  const fleetCopy = useFleetCopy();
  const watchConnectedAria = fleetCopy.btcTable.chainWatch;
  const portfolioBase = normalizeFleetCurrency(baseCurrency);

  if (rows.length === 0) {
    return (
      <p className={cn(FLEET_EMPTY_CALM_CLASS, "py-10 md:hidden")}>
        {fleetCopy.btcTable.empty}
      </p>
    );
  }

  return (
    <>
      {hideDayChange ? (
        <p className="captain-type-meta mb-2 text-muted-foreground md:hidden">
          {fleetCopy.mobileCards.dayUnavailableNote}
        </p>
      ) : null}
      <ul
        className="fleet-stagger fleet-mobile-tile-list md:hidden"
        aria-label={fleetCopy.btcTable.mobileListAria}
      >
        {rows.map((row) => {
          const coin = fleetBitcoinCoinTitle(row.symbol) ?? "Bitcoin BTC";
          const title = fleetPositionTitle(row);
          const account = row.accountName?.trim() || title;
          const feedLabel = fleetCopy.priceFeedStatusLabel(
            row.priceFeedStatus,
            {
              priceUnavailable: row.priceUnavailable,
            },
          );
          const showFeedBadge =
            row.priceFeedStatus !== "live" && row.priceFeedStatus !== "na";
          const qtyLabel = `${formatQty(row.quantity ?? 0)} ${coin}`;
          const weightText = formatPctValue(row.weightPct);
          const isHighlighted =
            highlightSymbol != null &&
            highlightSymbol.trim().toUpperCase() === row.symbol.toUpperCase();

          return (
            <li key={row.id}>
              <div
                className={cn(
                  "fleet-mobile-row relative",
                  isHighlighted && "fleet-mobile-card--highlighted",
                )}
              >
                <button
                  type="button"
                  {...{
                    [FLEET_ROW_DATA_ATTR]: fleetPositionKey(
                      row.accountId,
                      row.symbol,
                    ),
                  }}
                  onClick={() => onSelect(row)}
                  className={cn(
                    "captain-touch absolute inset-0 z-0",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--captain-gold)]/30",
                    isHighlighted && FLEET_ROW_HIGHLIGHTED_CLASS,
                  )}
                  aria-label={fleetCopy.table.viewPositionAria(account)}
                />

                <div className="relative z-10 min-w-0 px-3 py-4 pointer-events-none">
                  {/* Band 1 — BTC · wallet · optional feed · › */}
                  <div className="flex min-h-8 min-w-0 items-center gap-1.5">
                    <HoldingLogo
                      holding={row}
                      className="pointer-events-none"
                    />
                    <span className="min-w-0 truncate font-mono text-base font-semibold leading-none tracking-tight text-foreground">
                      {title}
                    </span>
                    <FleetCfdMark
                      symbol={row.symbol}
                      label={fleetCopy.btcTable.cfdMark}
                    />
                    <div className="flex min-w-0 flex-1 items-center gap-1">
                      <p className="min-w-0 truncate font-medium leading-none text-foreground">
                        {account}
                      </p>
                      {row.hasBtcWatchConnection ? (
                        <AccountConnectedIconMark
                          ariaLabel={watchConnectedAria}
                          className="shrink-0"
                        />
                      ) : null}
                    </div>
                    {showFeedBadge ? (
                      <Badge
                        variant="outline"
                        className={cn(
                          "captain-type-meta h-6 max-w-[4.75rem] shrink-0 truncate px-1.5 font-medium leading-none",
                          feedBadgeClass(row.priceFeedStatus),
                        )}
                        title={feedLabel}
                      >
                        {feedLabel}
                      </Badge>
                    ) : null}
                    <ChevronRight
                      className="size-5 shrink-0 text-muted-foreground"
                      aria-hidden
                    />
                  </div>

                  <div
                    className={cn(
                      "mt-3 grid min-w-0 gap-x-3",
                      hideDayChange ? "grid-cols-1" : "grid-cols-2",
                    )}
                  >
                    <p className="captain-type-label min-w-0 truncate leading-none text-muted-foreground">
                      {fleetCopy.mobileCards.value}
                    </p>
                    {hideDayChange ? null : (
                      <p className="captain-type-label min-w-0 truncate text-right leading-none text-muted-foreground">
                        {fleetCopy.btcTable.dayChange}
                      </p>
                    )}
                  </div>
                  <div
                    className={cn(
                      "mt-1 grid min-w-0 items-baseline gap-x-3",
                      hideDayChange ? "grid-cols-1" : "grid-cols-2",
                    )}
                  >
                    <div className="min-w-0">
                      <MarketValueFxCell
                        marketValue={row.marketValue}
                        marketValueNative={row.marketValueNative}
                        currency={row.currency}
                        fxRate={row.fxRate}
                        baseCurrency={portfolioBase}
                        fxAsOf={fxAsOf}
                        fxStale={fxStale}
                        className="block max-w-full text-base leading-none"
                      />
                    </div>
                    {hideDayChange ? null : (
                      <FleetDayChangeCell
                        changePct={row.dayChangePct}
                        marketValue={row.marketValue}
                        baseCurrency={portfolioBase}
                        compact
                        className="text-right"
                      />
                    )}
                  </div>

                  <p className="mt-2 flex min-w-0 items-baseline gap-x-1 truncate">
                    {/* Meaningful companion — sleeve weight, not meta chrome. */}
                    <span className="shrink-0 font-mono text-sm tabular-nums text-muted-foreground">
                      <FormattedAmount text={weightText} />
                    </span>
                    <span className="captain-type-meta min-w-0 truncate text-muted-foreground/85">
                      <span aria-hidden>· </span>
                      <FormattedNumericText text={qtyLabel} />
                    </span>
                  </p>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}

"use client";

import { ChevronRight } from "lucide-react";

import { MarketValueFxCell } from "@/components/captain/market-value-fx-cell";
import {
  FormattedAmount,
  FormattedNumericText,
} from "@/components/ui/formatted-amount";
import { useFleetCopy } from "@/hooks/use-fleet-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { formatDate, formatPctValue } from "@/lib/captain/core/formatters";
import {
  cashAccountLine,
  cashCurrencyCode,
} from "@/lib/captain/fleet/fleet-cash-identity-shared";
import {
  FLEET_ROW_DATA_ATTR,
  fleetPositionKey,
} from "@/lib/captain/fleet/fleet-reconcile-shared";
import type { FleetRow } from "@/lib/captain/fleet/fleet-shared";
import { FLEET_EMPTY_CALM_CLASS } from "@/lib/captain/fleet/fleet-ui-shared";
import { normalizeFleetCurrency } from "@/lib/captain/fleet/market-value-fx-shared";
import { cn } from "@/lib/utils";

type FleetCashMobileCardsProps = {
  rows: FleetRow[];
  baseCurrency: string;
  fxAsOf?: string | null;
  fxStale?: boolean;
  onSelect: (row: FleetRow) => void;
};

/**
 * Mobile cash rows — same list chrome as equity FleetMobileCards:
 * currency-first identity · 2-col Wert/Gewicht · last activity · ›
 * No sparkline / momentum / feed (cash-specific).
 */
export function FleetCashMobileCards({
  rows,
  baseCurrency,
  fxAsOf,
  fxStale = false,
  onSelect,
}: FleetCashMobileCardsProps) {
  const fleetCopy = useFleetCopy();
  const { formatLocale } = useFormatBaseMoney();
  const portfolioBase = normalizeFleetCurrency(baseCurrency);

  if (rows.length === 0) {
    return (
      <p className={cn(FLEET_EMPTY_CALM_CLASS, "py-10 md:hidden")}>
        {fleetCopy.cashTable.empty}
      </p>
    );
  }

  return (
    <ul
      className="fleet-stagger fleet-mobile-tile-list md:hidden"
      aria-label={fleetCopy.cashTable.mobileListAria}
    >
      {rows.map((row) => {
        const code = cashCurrencyCode(row);
        const accountLine = cashAccountLine(row, code);
        const lastDate = formatDate(row.lastPurchaseDate, formatLocale);
        const weightText = formatPctValue(row.weightPct, formatLocale);

        return (
          <li key={row.id}>
            <div className="fleet-mobile-row relative">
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
                )}
                aria-label={fleetCopy.table.viewPositionAria(
                  accountLine ? `${code} · ${accountLine}` : code,
                )}
              />

              <div className="relative z-10 min-w-0 px-3 py-4 pointer-events-none">
                {/* Band 1 — EUR · account · › */}
                <div className="flex h-6 min-w-0 items-center gap-1.5">
                  <span className="shrink-0 font-mono text-base font-semibold leading-none tracking-tight text-foreground">
                    {code}
                  </span>
                  {accountLine ? (
                    <p className="captain-type-meta min-w-0 flex-1 truncate leading-none text-muted-foreground">
                      {accountLine}
                    </p>
                  ) : (
                    <span className="min-w-0 flex-1" aria-hidden />
                  )}
                  <ChevronRight
                    className="size-5 shrink-0 text-muted-foreground"
                    aria-hidden
                  />
                </div>

                {/* Stats — Wert | Gewicht; min-w-0 so long DE EUR fits */}
                <div className="mt-3 grid min-w-0 grid-cols-2 gap-x-2">
                  <p className="captain-type-label min-w-0 truncate leading-none text-muted-foreground">
                    {fleetCopy.cashTable.balance}
                  </p>
                  <p className="captain-type-label min-w-0 truncate text-right leading-none text-muted-foreground">
                    {fleetCopy.cashTable.weight}
                  </p>
                </div>
                <div className="mt-1 grid min-w-0 grid-cols-2 items-baseline gap-x-2">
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
                  <p className="min-w-0 truncate text-right font-mono text-sm font-medium leading-none tabular-nums text-foreground/85">
                    <FormattedAmount text={weightText} />
                  </p>
                </div>

                {lastDate && lastDate !== "—" ? (
                  <p className="captain-type-meta mt-2 min-w-0 truncate text-muted-foreground/80">
                    <FormattedNumericText
                      text={fleetCopy.cashTable.mobileLast(lastDate)}
                    />
                  </p>
                ) : null}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

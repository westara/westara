"use client";

import { FleetCfdMark } from "@/components/captain/fleet/fleet-cfd-mark";
import { FleetNameLink } from "@/components/captain/fleet/fleet-name-link";
import { FleetPreciousMetalMark } from "@/components/captain/fleet/fleet-precious-metal-mark";
import { FleetRowStatusDots } from "@/components/captain/fleet/fleet-row-status-dots";
import { FleetSymbolLink } from "@/components/captain/fleet/fleet-symbol-link";
import { FleetAccountConsolidationHint } from "@/components/captain/fleet-account-consolidation-hint";
import { HoldingLogo } from "@/components/captain/holdings/holding-logo";
import { useFleetCopy } from "@/hooks/use-fleet-copy";
import { fleetNicknameNameWhisper } from "@/lib/captain/fleet/fleet-focus-shared";
import type { FleetRow } from "@/lib/captain/fleet/fleet-shared";
import { normalizeFleetCurrency } from "@/lib/captain/fleet/market-value-fx-shared";
import { cn } from "@/lib/utils";

type FleetIdentityCellProps = {
  row: FleetRow;
  portfolioBase: string;
  onConfigureFeed?: (row: FleetRow) => void;
  onEditPosition?: (row: FleetRow) => void;
  className?: string;
};

/** Name cell: ticker beside the company, account quieter underneath. */
export function FleetIdentityCell({
  row,
  portfolioBase,
  onConfigureFeed,
  onEditPosition,
  className,
}: FleetIdentityCellProps) {
  const fleetCopy = useFleetCopy();
  const nameWhisper = fleetNicknameNameWhisper(row);
  const account = row.accountName?.trim() || "";
  const quoteCurrency = normalizeFleetCurrency(row.currency, portfolioBase);
  const showCurrency = quoteCurrency !== portfolioBase;

  return (
    <span
      className={cn(
        "flex w-full min-w-0 items-center gap-2 overflow-hidden",
        className,
      )}
    >
      <HoldingLogo holding={row} />
      <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5 overflow-hidden">
        <span className="flex w-full min-w-0 items-baseline gap-1.5 overflow-hidden">
          <FleetSymbolLink
            row={row}
            onConfigureFeed={onConfigureFeed}
            className="inline w-auto shrink-0"
          />
          <FleetPreciousMetalMark row={row} />
          {nameWhisper ? (
            <FleetNameLink
              row={row}
              onEditPosition={onEditPosition}
              tone="beside"
              label={nameWhisper}
              className="block min-w-0 shrink"
            />
          ) : null}
          <FleetCfdMark
            symbol={row.symbol}
            label={fleetCopy.btcTable.cfdMark}
          />
          <FleetRowStatusDots row={row} onConfigureFeed={onConfigureFeed} />
          {showCurrency ? (
            <span className="captain-type-meta shrink-0 font-mono text-muted-foreground">
              {quoteCurrency}
            </span>
          ) : null}
        </span>
        {account ? (
          <span className="captain-type-meta flex min-w-0 max-w-full items-center gap-1 text-muted-foreground">
            <span className="min-w-0 truncate">{account}</span>
            {row.consolidation ? (
              <FleetAccountConsolidationHint
                consolidation={row.consolidation}
                className="shrink-0"
              />
            ) : null}
          </span>
        ) : null}
      </span>
    </span>
  );
}

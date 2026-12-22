"use client";

import { useInstrumentSetupCopy } from "@/hooks/use-instrument-setup-copy";
import { captainCoinTicker } from "@/lib/captain/bridge/treasury-shared";
import type { FleetRow } from "@/lib/captain/fleet/fleet-shared";
import { fleetRowSupportsLiveFeed } from "@/lib/captain/pricing/instrument-shared";
import { cn } from "@/lib/utils";

type FleetSymbolLinkProps = {
  row: FleetRow;
  onConfigureFeed?: (row: FleetRow) => void;
  className?: string;
};

export function FleetSymbolLink({
  row,
  onConfigureFeed,
  className,
}: FleetSymbolLinkProps) {
  const setupCopy = useInstrumentSetupCopy();
  const displaySymbol = captainCoinTicker(row.symbol);
  const baseClass = cn(
    // p-0 + text-left: flush left edge with the company name beside it.
    // Foreground, not gold — the ticker is a label, not a status.
    "block w-full p-0 text-left text-sm font-semibold tracking-tight text-foreground",
    className,
  );

  if (!onConfigureFeed || !fleetRowSupportsLiveFeed(row)) {
    return <span className={baseClass}>{displaySymbol}</span>;
  }

  return (
    <button
      type="button"
      className={cn(
        baseClass,
        "rounded-sm underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40",
      )}
      aria-label={setupCopy.ariaConfigureListing(displaySymbol)}
      onClick={(event) => {
        event.stopPropagation();
        onConfigureFeed(row);
      }}
    >
      {displaySymbol}
    </button>
  );
}

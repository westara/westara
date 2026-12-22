"use client";

import type { FleetRow } from "@/lib/captain/fleet/fleet-shared";
import {
  fleetFeedTargetLabel,
  fleetRowSupportsLiveFeed,
  type PriceFeedStatus,
} from "@/lib/captain/pricing/instrument-shared";
import { cn } from "@/lib/utils";

type FleetFeedTargetProps = {
  row: FleetRow;
  onConfigureFeed?: (row: FleetRow) => void;
  className?: string;
};

function feedTargetStatusClass(status: PriceFeedStatus): string {
  switch (status) {
    case "live":
      return "text-emerald-700/80 dark:text-emerald-400/90";
    case "delayed":
      return "text-muted-foreground";
    case "stale":
    case "unresolved":
      return "text-amber-700/90 dark:text-amber-400/90";
    default:
      return "text-muted-foreground";
  }
}

export function FleetFeedTarget({
  row,
  onConfigureFeed,
  className,
}: FleetFeedTargetProps) {
  const target = fleetFeedTargetLabel(row);
  if (!target) return null;

  const baseClass = cn(
    // p-0 + text-left: same left edge as symbol (AMZN / AMZ.DE stack)
    "block w-full max-w-[120px] truncate p-0 text-left font-mono text-sm leading-tight tabular-nums",
    feedTargetStatusClass(row.priceFeedStatus),
    className,
  );

  if (!onConfigureFeed || !fleetRowSupportsLiveFeed(row)) {
    return (
      <span className={baseClass} title={target}>
        {target}
      </span>
    );
  }

  return (
    <button
      type="button"
      className={cn(
        baseClass,
        "rounded-sm underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40",
      )}
      title={target}
      aria-label={`Live quote target ${target} for ${row.symbol}`}
      onClick={(event) => {
        event.stopPropagation();
        onConfigureFeed(row);
      }}
    >
      {target}
    </button>
  );
}

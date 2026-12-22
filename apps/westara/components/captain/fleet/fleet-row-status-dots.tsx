"use client";

import { AlertTriangle, Clock, Radio } from "lucide-react";

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useFleetCopy } from "@/hooks/use-fleet-copy";
import type { FleetRow } from "@/lib/captain/fleet/fleet-shared";
import { resolveMarketSessionStatus } from "@/lib/captain/pricing/market-session-shared";
import { cn } from "@/lib/utils";

type FleetRowStatusDotsProps = {
  row: FleetRow;
  onConfigureFeed?: (row: FleetRow) => void;
};

export function FleetRowStatusDots({
  row,
  onConfigureFeed,
}: FleetRowStatusDotsProps) {
  const fleetCopy = useFleetCopy();
  const reconcileLabel = fleetCopy.reconcileBadgeLabel(row.reconcile);
  const needsFeed =
    row.priceFeedStatus === "unresolved" || row.priceFeedStatus === "stale";
  const feedStatusLabel = fleetCopy.priceFeedStatusLabel(row.priceFeedStatus, {
    priceUnavailable: row.priceUnavailable,
  });
  const sessionStatus = resolveMarketSessionStatus(
    row.assetClass,
    row.pricingTicker,
  );
  const marketClosed =
    !needsFeed &&
    (row.priceFeedStatus === "delayed" || sessionStatus === "closed");
  const sessionLabel =
    sessionStatus === "closed"
      ? fleetCopy.priceMark.sessionClosed
      : feedStatusLabel;

  if (!reconcileLabel && !needsFeed && !marketClosed) return null;

  return (
    <TooltipProvider delay={200}>
      <span className="inline-flex items-center gap-0.5">
        {reconcileLabel ? (
          <Tooltip>
            <TooltipTrigger
              type="button"
              className="inline-flex size-4 items-center justify-center rounded-sm text-[var(--captain-crimson)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--captain-gold)]/40"
              aria-label={reconcileLabel}
              onClick={(event) => event.stopPropagation()}
            >
              <AlertTriangle className="size-3" aria-hidden />
            </TooltipTrigger>
            <TooltipContent>{reconcileLabel}</TooltipContent>
          </Tooltip>
        ) : null}
        {needsFeed ? (
          <Tooltip>
            <TooltipTrigger
              type="button"
              className={cn(
                "inline-flex size-4 items-center justify-center rounded-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--captain-gold)]/40",
                row.priceFeedStatus === "unresolved"
                  ? "text-amber-600 dark:text-amber-400"
                  : "text-muted-foreground",
              )}
              aria-label={fleetCopy.statusDots.configureFeedAria(
                feedStatusLabel,
              )}
              onClick={(event) => {
                event.stopPropagation();
                onConfigureFeed?.(row);
              }}
            >
              <Radio className="size-3" aria-hidden />
            </TooltipTrigger>
            <TooltipContent>
              {feedStatusLabel}
              {onConfigureFeed ? fleetCopy.statusDots.clickToFix : ""}
            </TooltipContent>
          </Tooltip>
        ) : null}
        {marketClosed ? (
          <Tooltip>
            <TooltipTrigger
              type="button"
              className="inline-flex size-4 items-center justify-center rounded-sm text-muted-foreground/80 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--captain-gold)]/40"
              aria-label={sessionLabel}
              onClick={(event) => event.stopPropagation()}
            >
              <Clock className="size-3" aria-hidden />
            </TooltipTrigger>
            <TooltipContent>
              {sessionLabel}
              {row.priceFeedStatus === "delayed" && feedStatusLabel
                ? ` · ${feedStatusLabel}`
                : ""}
            </TooltipContent>
          </Tooltip>
        ) : null}
      </span>
    </TooltipProvider>
  );
}

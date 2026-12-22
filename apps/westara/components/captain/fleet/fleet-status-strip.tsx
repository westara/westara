"use client";

import {
  FormattedAmount,
  FormattedNumericText,
} from "@/components/ui/formatted-amount";
import { useFleetCopy } from "@/hooks/use-fleet-copy";
import { useFleetReconcile } from "@/hooks/use-fleet-reconcile";
import { useFormatLocale } from "@/hooks/use-format-locale";
import {
  formatMoney,
  formatSignedMoney,
  formatSignedPct,
} from "@/lib/captain/core/formatters";
import { fleetUnrealizedPctFromCost } from "@/lib/captain/fleet/fleet-focus-shared";
import { fleetPnlClass } from "@/lib/captain/fleet/fleet-shared";
import { cn } from "@/lib/utils";

function FleetReconcileLinks() {
  const fleetCopy = useFleetCopy();
  const { reconciling, rebuilding, healDrift, rebuildAll } =
    useFleetReconcile();

  return (
    <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 captain-type-meta text-muted-foreground/80">
      <button
        type="button"
        className="captain-touch inline-flex min-h-11 items-center rounded-sm underline decoration-border/80 underline-offset-2 transition-colors hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50 md:min-h-0"
        disabled={reconciling || rebuilding}
        onClick={() => void healDrift()}
      >
        {reconciling
          ? fleetCopy.statusStrip.syncing
          : fleetCopy.statusStrip.syncFromLogbook}
      </button>
      <span aria-hidden>·</span>
      <button
        type="button"
        className="captain-touch inline-flex min-h-11 items-center rounded-sm underline decoration-border/80 underline-offset-2 transition-colors hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50 md:min-h-0"
        disabled={reconciling || rebuilding}
        onClick={() => void rebuildAll()}
      >
        {rebuilding
          ? fleetCopy.statusStrip.rebuilding
          : fleetCopy.statusStrip.rebuildAllBackfill}
      </button>
    </p>
  );
}

type FleetStatusStripProps = {
  totalAum: number;
  unrealizedPnl: number;
  costBasis: number;
  positionCount: number;
  driftCount?: number;
  baseCurrency?: string;
  className?: string;
  /** Drift links only. The Unrealisiert hero replaces the book total. */
  showBookLine?: boolean;
};

/**
 * Book line for Finanzwerte. Sleeve bands carry the split. This is the
 * single total, open P&L, and cost — not a second card of the same numbers.
 */
export function FleetStatusStrip({
  totalAum,
  unrealizedPnl,
  costBasis,
  positionCount,
  driftCount = 0,
  baseCurrency = "EUR",
  className,
  showBookLine = true,
}: FleetStatusStripProps) {
  const fleetCopy = useFleetCopy();
  const formatLocale = useFormatLocale();
  const unrealizedPct = fleetUnrealizedPctFromCost(unrealizedPnl, costBasis);
  const valueText = formatMoney(totalAum, baseCurrency, true, formatLocale);
  const countLabel = `${positionCount} ${
    positionCount === 1
      ? fleetCopy.statusStrip.positionSingular
      : fleetCopy.statusStrip.positionPlural
  }`;
  const unrealizedText =
    unrealizedPct != null
      ? `${formatSignedMoney(unrealizedPnl, baseCurrency, formatLocale)} (${formatSignedPct(unrealizedPct, formatLocale)})`
      : formatSignedMoney(unrealizedPnl, baseCurrency, formatLocale);
  const costText =
    costBasis > 0
      ? formatMoney(costBasis, baseCurrency, true, formatLocale)
      : null;

  return (
    <div
      className={cn("min-w-0", className)}
      data-testid={showBookLine ? "fleet-book-line" : undefined}
    >
      {showBookLine ? (
        <>
          <p className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="text-base font-semibold text-[var(--captain-gold)]">
              <FormattedAmount text={valueText} surface="hero" zero="figure" />
            </span>
            <span className="text-border/80" aria-hidden>
              ·
            </span>
            <span className="captain-type-meta text-muted-foreground">
              {countLabel}
            </span>
          </p>
          <p className="mt-0.5 flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="inline-flex max-w-full flex-wrap items-baseline gap-x-2">
              <span className="captain-type-meta text-muted-foreground">
                {fleetCopy.statusStrip.unrealizedPnl}
              </span>
              <span
                className={cn(
                  "text-base font-medium md:text-sm",
                  fleetPnlClass(unrealizedPnl),
                )}
              >
                <FormattedNumericText text={unrealizedText} zero="figure" />
              </span>
            </span>
            {costText ? (
              <span className="inline-flex max-w-full flex-wrap items-baseline gap-x-2">
                <span className="hidden text-border/80 md:inline" aria-hidden>
                  ·
                </span>
                <span className="captain-type-meta text-muted-foreground">
                  {fleetCopy.statusStrip.costBasis}
                </span>
                <span className="text-base font-medium text-foreground md:text-sm">
                  <FormattedAmount text={costText} zero="figure" />
                </span>
              </span>
            ) : null}
          </p>
        </>
      ) : null}
      {driftCount > 0 ? (
        <>
          <p className="captain-type-meta mt-1.5 text-[var(--captain-crimson)]">
            {fleetCopy.statusStrip.outOfSync(driftCount)}
          </p>
          <FleetReconcileLinks />
        </>
      ) : null}
    </div>
  );
}

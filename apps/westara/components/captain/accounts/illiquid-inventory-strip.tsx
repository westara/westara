"use client";

import { AmountDisplay } from "@/components/ui/amount-display";
import { useAccountsCopy } from "@/hooks/use-accounts-copy";
import type { IlliquidInventoryStripStats } from "@/lib/captain/accounts/illiquid-net-shared";
import { DEFAULT_PORTFOLIO_BASE } from "@/lib/captain/fx/fx-shared";
import { cn } from "@/lib/utils";

type IlliquidInventoryStripProps = {
  stats: IlliquidInventoryStripStats;
  baseCurrency?: string;
  className?: string;
};

export function IlliquidInventoryStrip({
  stats,
  baseCurrency = DEFAULT_PORTFOLIO_BASE,
  className,
}: IlliquidInventoryStripProps) {
  const copy = useAccountsCopy();
  const omitted = stats.assetCount - stats.includedCount;
  const omittedWhisper =
    stats.includedCount > 0 && omitted > 0
      ? copy.illiquid.stripNotIncluded(omitted)
      : undefined;

  return (
    <section
      className={cn("fleet-kpi-strip", className)}
      aria-label={copy.illiquid.stripAria}
    >
      <div
        data-testid="illiquid-inventory-strip"
        className="captain-kpi-card accounts-kpi overflow-hidden border-card-line/60 px-4 py-3 sm:px-6 sm:py-4"
      >
        <div className="grid min-w-0 grid-cols-2 items-start gap-x-3 lg:gap-x-6">
          <div className="flex min-w-0 flex-col gap-1">
            <p className="captain-type-label text-pretty text-muted-foreground">
              {copy.illiquid.stripIncluded}
            </p>
            {stats.includedCount > 0 ? (
              <AmountDisplay
                value={stats.includedNet}
                currency={baseCurrency}
                size="lg"
                signed={stats.includedNet < 0}
              />
            ) : (
              <p className="font-mono text-base font-semibold tabular-nums tracking-tight text-muted-foreground">
                —
              </p>
            )}
            <p className="captain-type-meta min-h-[1.4em] text-pretty text-muted-foreground">
              {copy.illiquid.stripYourValueHint}
            </p>
          </div>
          <div className="flex min-w-0 flex-col gap-1 text-right">
            <p className="captain-type-label text-pretty text-muted-foreground">
              {copy.illiquid.stripAssets}
            </p>
            <p className="font-mono text-base font-semibold tabular-nums tracking-tight text-foreground">
              {stats.assetCount}
            </p>
            <p
              className="captain-type-meta min-h-[1.4em] text-muted-foreground"
              aria-hidden
            >
              {"\u00a0"}
            </p>
          </div>
        </div>
        {omittedWhisper ? (
          <p className="captain-type-meta mt-2 text-muted-foreground">
            {omittedWhisper}
          </p>
        ) : null}
      </div>
    </section>
  );
}

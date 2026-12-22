"use client";

import { LayoutDashboard, LineChart } from "lucide-react";
import { useMemo } from "react";

import { MarketingSampleBadge } from "@/components/auth/marketing-sample-badge";
import { BridgeCharts } from "@/components/captain/bridge/bridge-charts";
import { BridgeKpiSection } from "@/components/captain/bridge-kpi-section";
import { useAuthCopy } from "@/hooks/use-auth-copy";
import {
  BRIDGE_MARKETING_DEMO_ALLOCATION,
  BRIDGE_MARKETING_DEMO_AUM,
  BRIDGE_MARKETING_DEMO_KPI,
} from "@/lib/captain/auth/bridge-marketing-demo-shared";
import { cn } from "@/lib/utils";

type BridgeMarketingPreviewProps = {
  className?: string;
  /**
   * Layout density:
   * - compact — auth sidebar (KPIs + charts)
   * - hero — welcome morning summary
   * - holdings — paths “Investments” allocation slice only (not a second Bridge)
   */
  density?: "compact" | "hero" | "holdings";
  /** Optional caption below the figure — welcome hero supplies its own. */
  showCaption?: boolean;
  /**
   * Quiet “Sample / Beispiel” pill — demo numbers only (auth conversion, marketing).
   * Default on; set false when embedding without money KPIs (e.g. pure decorative).
   */
  showSampleBadge?: boolean;
};

export function BridgeMarketingPreview({
  className,
  density = "compact",
  showCaption = false,
  showSampleBadge = true,
}: BridgeMarketingPreviewProps) {
  const auth = useAuthCopy();
  const preview = auth.bridgePreview;
  const { allocationLabels } = preview;
  const isHero = density === "hero";
  const isHoldings = density === "holdings";
  const homeCurrency = BRIDGE_MARKETING_DEMO_KPI.baseCurrency ?? "EUR";
  const homeCurrencyBadge = preview.homeCurrencyBadge(homeCurrency);
  const homeCurrencyAria = preview.homeCurrencyAria(homeCurrency);
  const allocation = useMemo(
    () =>
      BRIDGE_MARKETING_DEMO_ALLOCATION.map((slice) => ({
        ...slice,
        label:
          allocationLabels[slice.key as keyof typeof allocationLabels] ??
          slice.label,
      })),
    [allocationLabels],
  );

  const eyebrow = isHoldings ? preview.holdingsEyebrow : preview.eyebrow;
  const title = isHoldings ? preview.holdingsTitle : preview.title;
  const subtitle = isHoldings ? preview.holdingsSubtitle : preview.subtitle;
  const ariaLabel = isHoldings ? preview.holdingsAria : preview.ariaLabel;

  return (
    <figure
      className={cn(
        "relative h-full min-w-0 w-full overflow-hidden rounded-2xl border border-[var(--captain-gold)]/20 bg-card/60 shadow-[0_24px_48px_-28px] shadow-foreground/20 ring-1 ring-border/40",
        isHero && "marketing-bridge-preview-hero",
        isHoldings && "marketing-bridge-preview-holdings",
        className,
      )}
      aria-label={ariaLabel}
    >
      <div
        className={cn(
          "bridge-page-calm pointer-events-none min-w-0 select-none",
          isHoldings
            ? "space-y-3 p-4"
            : isHero
              ? "space-y-3 p-3.5 sm:space-y-4 sm:p-5 lg:space-y-5 lg:p-6"
              : "space-y-4 p-4",
          !isHoldings && "[&_.captain-kpi-scroll]:sm:grid-cols-3",
          !isHoldings &&
            (isHero
              ? "[&_.fleet-kpi-value]:text-[0.9375rem] sm:[&_.fleet-kpi-value]:text-base lg:[&_.fleet-kpi-value]:text-lg"
              : "[&_.fleet-kpi-value]:text-base sm:[&_.fleet-kpi-value]:text-lg"),
          /* Holdings: figure title already says “Portfolio mix” — hide product section chrome. */
          isHoldings &&
            "[&_.bridge-allocation-section-header]:hidden [&_.bridge-charts]:gap-0",
        )}
      >
        <div
          className={cn(
            "flex items-start gap-3 border-b border-border/50",
            isHero ? "pb-2.5 sm:pb-3" : "pb-3",
          )}
        >
          <div className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-[var(--captain-gold)]/20 bg-[var(--captain-gold)]/10">
            {isHoldings ? (
              <LineChart
                className="size-4 text-[var(--captain-gold)]"
                aria-hidden
              />
            ) : (
              <LayoutDashboard
                className="size-4 text-[var(--captain-gold)]"
                aria-hidden
              />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              {eyebrow}
            </p>
            <p
              className={cn(
                "font-semibold tracking-tight text-foreground",
                isHero
                  ? "text-base sm:text-lg lg:text-xl"
                  : "text-lg sm:text-xl",
              )}
            >
              {title}
            </p>
            {isHero ? (
              <span className="sr-only">{subtitle}</span>
            ) : (
              <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">
                {subtitle}
              </p>
            )}
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1.5 sm:flex-row sm:items-center">
            {showSampleBadge ? (
              <MarketingSampleBadge
                label={preview.sampleBadge}
                ariaLabel={preview.sampleBadgeAria}
              />
            ) : null}
            {!isHoldings ? (
              <span
                className={cn(
                  "shrink-0 rounded-full border border-border/60 bg-muted/20 font-mono font-medium tabular-nums text-muted-foreground",
                  isHero
                    ? "px-2 py-0.5 text-[0.625rem] tracking-wide sm:px-2.5 sm:text-[0.6875rem]"
                    : "px-2.5 py-1 text-[0.6875rem] tracking-wide",
                )}
                title={homeCurrencyAria}
              >
                <span className="sr-only">{homeCurrencyAria}. </span>
                {homeCurrencyBadge}
              </span>
            ) : null}
          </div>
        </div>

        {!isHoldings ? (
          <BridgeKpiSection
            data={BRIDGE_MARKETING_DEMO_KPI}
            compactNumbers
            /* Treasury (cash · equities · BTC) is the marketing completeness proof. */
            showTreasury
            density={isHero ? "compact" : "default"}
          />
        ) : null}

        <BridgeCharts
          allocation={allocation}
          heatmap={[]}
          totalAum={BRIDGE_MARKETING_DEMO_AUM}
          /* Holdings slice: keep allocation labels plain (no multi-currency cash rewrite). */
          cashCurrencies={
            isHoldings
              ? undefined
              : BRIDGE_MARKETING_DEMO_KPI.treasury?.cashCurrencies
          }
          compactNumbers
          layout={isHero ? "hero" : "preview"}
          showHeatmap={false}
        />
      </div>

      {showCaption && !isHoldings ? (
        <figcaption
          className={cn(
            "border-t border-border/40 text-center text-sm leading-relaxed text-muted-foreground/90 lg:text-left",
            isHero ? "px-5 py-3.5 sm:px-6" : "px-4 py-3",
          )}
        >
          {preview.caption}
        </figcaption>
      ) : (
        <figcaption className="sr-only">
          {isHoldings ? preview.holdingsAria : preview.caption}
        </figcaption>
      )}
    </figure>
  );
}

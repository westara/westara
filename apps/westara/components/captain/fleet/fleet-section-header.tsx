"use client";

import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";

import {
  FormattedAmount,
  FormattedNumericText,
} from "@/components/ui/formatted-amount";
import { useFleetCopy } from "@/hooks/use-fleet-copy";
import { useFormatLocale } from "@/hooks/use-format-locale";
import {
  formatMoney,
  formatPctValue,
  formatSignedMoney,
  formatSignedPct,
} from "@/lib/captain/core/formatters";
import { fleetSleeveCostSummary } from "@/lib/captain/fleet/fleet-focus-shared";
import { fleetPnlClass } from "@/lib/captain/fleet/fleet-shared";
import { normalizeFleetCurrency } from "@/lib/captain/fleet/market-value-fx-shared";
import { cn } from "@/lib/utils";

type FleetSectionHeaderProps = {
  title: string;
  count: number;
  marketValue: number;
  weightPct: number;
  baseCurrency: string;
  /** Quiet secondary meta (e.g. "2.24 BTC") after value · weight. */
  quantityLabel?: string;
  /** Live FX whisper (e.g. "1 BTC = 97.234,50 EUR"). */
  rateLabel?: string;
  rateStale?: boolean;
  /** Sleeve day P&L — omit when no visible row has a mark. */
  dayChange?: number | null;
  dayChangePct?: number | null;
  /** Open P&L vs cost. Omit on cash (unrealized is zero by construction). */
  unrealizedPnl?: number | null;
  costBasis?: number | null;
  /** Localized count label, e.g. "3 Positionen" / "1 position". */
  countLabel: string;
  defaultExpanded?: boolean;
  /** Focused Equities / BTC views — chrome only, no collapse control. */
  collapsible?: boolean;
  /** Keep chrome when a filter emptied this section (do not look like “no stocks”). */
  keepWhenEmpty?: boolean;
  children: React.ReactNode;
};

export function FleetSectionHeader({
  title,
  count,
  marketValue,
  weightPct,
  baseCurrency,
  quantityLabel,
  rateLabel,
  rateStale = false,
  dayChange = null,
  dayChangePct = null,
  unrealizedPnl = null,
  costBasis = null,
  countLabel,
  defaultExpanded = true,
  collapsible = true,
  keepWhenEmpty = false,
  children,
}: FleetSectionHeaderProps) {
  const fleetCopy = useFleetCopy();
  const formatLocale = useFormatLocale();
  const portfolioBase = normalizeFleetCurrency(baseCurrency);
  const panelId = useId();
  const [expanded, setExpanded] = useState(defaultExpanded);

  if (count === 0 && !keepWhenEmpty) return null;

  const valueText = formatMoney(marketValue, portfolioBase, true, formatLocale);
  const weightText = formatPctValue(weightPct, formatLocale);
  const showDayChange = dayChange != null && dayChangePct != null;
  const dayChangeText = showDayChange
    ? `${formatSignedMoney(dayChange, portfolioBase, formatLocale)} (${formatSignedPct(dayChangePct, formatLocale)})`
    : undefined;
  const costSummary = fleetSleeveCostSummary(unrealizedPnl, costBasis);
  const costPnlText = costSummary
    ? costSummary.unrealizedPct != null
      ? `${formatSignedMoney(costSummary.unrealizedPnl, portfolioBase, formatLocale)} (${formatSignedPct(costSummary.unrealizedPct, formatLocale)})`
      : formatSignedMoney(
          costSummary.unrealizedPnl,
          portfolioBase,
          formatLocale,
        )
    : undefined;
  const costBasisText =
    costSummary && costSummary.costBasis > 0
      ? formatMoney(costSummary.costBasis, portfolioBase, true, formatLocale)
      : undefined;
  const open = !collapsible || expanded;
  const summaryAria = [
    title,
    valueText,
    weightText,
    dayChangeText
      ? `${fleetCopy.sectionDayChange} ${dayChangeText}`
      : undefined,
    costPnlText
      ? `${fleetCopy.statusStrip.unrealizedPnl} ${costPnlText}`
      : undefined,
    costBasisText
      ? `${fleetCopy.statusStrip.costBasis} ${costBasisText}`
      : undefined,
    quantityLabel,
    rateLabel,
    countLabel,
    collapsible
      ? open
        ? fleetCopy.sectionHide
        : fleetCopy.sectionShow
      : undefined,
  ]
    .filter(Boolean)
    .join(", ");

  const valueEl = (
    <span className="font-semibold text-foreground">
      <FormattedAmount text={valueText} />
    </span>
  );
  const weightEl = (
    <span className="shrink-0 text-muted-foreground">
      <FormattedAmount text={weightText} />
    </span>
  );
  const dayChangeEl =
    showDayChange && dayChangeText ? (
      <p
        className="mt-0.5 flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5"
        data-fleet-sleeve-day=""
        title={fleetCopy.sectionDayChangeHint}
      >
        <span className="captain-type-meta text-muted-foreground">
          {fleetCopy.sectionDayChange}
        </span>
        <span
          className={cn(
            "min-w-0 font-mono text-sm font-medium tabular-nums",
            fleetPnlClass(dayChange),
          )}
        >
          <FormattedNumericText text={dayChangeText} />
        </span>
      </p>
    ) : null;

  const chrome = (
    <>
      <p className="fleet-section-title captain-type-label text-muted-foreground">
        {title}
        <span className="ml-1.5 font-normal normal-case tracking-normal text-muted-foreground/65">
          ({count})
        </span>
      </p>
      <p className="fleet-section-metrics mt-1 flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 font-mono text-sm tabular-nums">
        {valueEl}
        <span className="text-border/80">·</span>
        {weightEl}
        {quantityLabel ? (
          <>
            <span className="text-border/80">·</span>
            <span className="min-w-0 text-muted-foreground">
              <FormattedNumericText text={quantityLabel} />
            </span>
          </>
        ) : null}
      </p>
      {costSummary && costPnlText ? (
        <p
          className="mt-0.5 flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5"
          data-fleet-sleeve-cost=""
        >
          <span className="inline-flex items-baseline gap-x-2 whitespace-nowrap">
            <span className="captain-type-meta text-muted-foreground">
              {fleetCopy.statusStrip.unrealizedPnl}
            </span>
            <span
              className={cn(
                "font-mono text-sm font-medium tabular-nums",
                fleetPnlClass(costSummary.unrealizedPnl),
              )}
            >
              <FormattedNumericText text={costPnlText} zero="figure" />
            </span>
          </span>
          {costBasisText ? (
            <span className="inline-flex items-baseline gap-x-2 whitespace-nowrap">
              <span className="hidden text-border/80 md:inline" aria-hidden>
                ·
              </span>
              <span className="captain-type-meta text-muted-foreground">
                {fleetCopy.statusStrip.costBasis}
              </span>
              <span className="font-medium text-foreground">
                <FormattedAmount text={costBasisText} zero="figure" />
              </span>
            </span>
          ) : null}
        </p>
      ) : null}
      {dayChangeEl}
      {rateLabel ? (
        <p
          className={cn(
            "captain-type-chrome mt-0.5 min-w-0 font-mono tracking-tight",
            rateStale
              ? "text-amber-700/80 dark:text-amber-400/80"
              : "text-muted-foreground/65",
          )}
        >
          <FormattedNumericText text={rateLabel} />
        </p>
      ) : null}
    </>
  );

  return (
    <section className="fleet-section-calm space-y-5">
      {collapsible ? (
        <button
          type="button"
          className="captain-touch group flex w-full items-center gap-3 rounded-md py-1.5 text-left transition-colors hover:bg-[var(--foreground-3)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/30 sm:gap-4"
          aria-expanded={expanded}
          aria-controls={panelId}
          aria-label={summaryAria}
          onClick={() => setExpanded((prev) => !prev)}
        >
          <div className="min-w-0 flex-1" aria-hidden>
            {chrome}
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5">
            {!expanded ? (
              <span className="captain-type-meta text-muted-foreground">
                {fleetCopy.sectionShow}
              </span>
            ) : null}
            <ChevronDown
              className={cn(
                "size-4 shrink-0 text-muted-foreground transition-[color,transform] duration-200 ease-out motion-reduce:transition-none group-hover:text-foreground",
                expanded && "rotate-180",
              )}
              aria-hidden
            />
          </span>
        </button>
      ) : (
        <div className="py-1.5">{chrome}</div>
      )}
      <div
        id={collapsible ? panelId : undefined}
        className={cn(
          "grid motion-reduce:transition-none",
          collapsible &&
            "transition-[grid-template-rows] duration-200 ease-out",
          open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
        )}
      >
        <div className="overflow-hidden">{children}</div>
      </div>
    </section>
  );
}

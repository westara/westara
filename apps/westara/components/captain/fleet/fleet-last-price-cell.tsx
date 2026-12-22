"use client";

/**
 * Last price with mark freshness — relative age, feed status, and market session.
 * Exception styling when feed is stale/unresolved (calm by default when live).
 */

import { useTranslations } from "next-intl";
import { useMemo } from "react";

import { CaptainStatusDot } from "@/components/captain/status-pill";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useCaptainLocale } from "@/hooks/use-captain-locale";
import { useFleetCopy } from "@/hooks/use-fleet-copy";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { formatPrice } from "@/lib/captain/core/formatters";
import { fleetQuoteAttention } from "@/lib/captain/fleet/fleet-shared";
import type { PriceFeedStatus } from "@/lib/captain/pricing/instrument-shared";
import type { MarketFreshnessTranslator } from "@/lib/captain/pricing/market-freshness-copy-shared";
import {
  buildPriceMarkPresentation,
  priceMarkStatusTone,
  resolvePriceMarkSessionStatus,
  resolvePriceMarkTimestamps,
} from "@/lib/captain/pricing/price-mark-freshness-shared";
import { cn } from "@/lib/utils";

type FleetLastPriceCellProps = {
  lastPrice: number | null;
  priceUpdatedAt: string | null;
  priceFeedStatus: PriceFeedStatus;
  /** Coin with no verified feed: label "price unavailable". */
  priceUnavailable?: boolean;
  assetClass: string;
  pricingTicker?: string | null;
  /** Quote currency for the last mark (instrument, not portfolio base). */
  currency?: string;
  className?: string;
  /** Larger mono for position sheet. */
  size?: "table" | "sheet";
};

function useMarketFreshnessT(): MarketFreshnessTranslator {
  const t = useTranslations("fleet.marketFreshness");
  return useMemo(
    () => (key, values) =>
      values
        ? t(key, values as Record<string, string | number | Date>)
        : t(key),
    [t],
  );
}

function usePriceMarkPresentation(input: {
  priceUpdatedAt: string | null;
  priceFeedStatus: PriceFeedStatus;
  priceUnavailable?: boolean;
  assetClass: string;
  pricingTicker?: string | null;
}) {
  const { locale } = useCaptainLocale();
  const fleetCopy = useFleetCopy();
  const marketFreshnessT = useMarketFreshnessT();

  return useMemo(() => {
    const { relativeLabel, clockLabel } = resolvePriceMarkTimestamps(
      input.priceUpdatedAt,
      marketFreshnessT,
      locale,
    );
    const sessionStatus = resolvePriceMarkSessionStatus(
      input.assetClass,
      input.pricingTicker,
    );
    return buildPriceMarkPresentation({
      priceUpdatedAt: input.priceUpdatedAt,
      priceFeedStatus: input.priceFeedStatus,
      feedStatusLabel: fleetCopy.priceFeedStatusLabel(input.priceFeedStatus, {
        priceUnavailable: input.priceUnavailable,
      }),
      labels: fleetCopy.priceMark,
      relativeLabel,
      clockLabel,
      sessionStatus,
      pricingTicker: input.pricingTicker,
    });
  }, [
    input.priceUpdatedAt,
    input.priceFeedStatus,
    input.priceUnavailable,
    input.assetClass,
    input.pricingTicker,
    marketFreshnessT,
    locale,
    fleetCopy,
  ]);
}

export function FleetLastPriceCell({
  lastPrice,
  priceUpdatedAt,
  priceFeedStatus,
  priceUnavailable,
  assetClass,
  pricingTicker,
  currency = "EUR",
  className,
  size = "table",
}: FleetLastPriceCellProps) {
  const formatLocale = useFormatLocale();
  const fleetCopy = useFleetCopy();
  const presentation = usePriceMarkPresentation({
    priceUpdatedAt,
    priceFeedStatus,
    priceUnavailable,
    assetClass,
    pricingTicker,
  });

  const formatted = formatPrice(lastPrice, formatLocale, currency);
  const attention = fleetQuoteAttention(priceFeedStatus, priceUnavailable);
  const missingQuote = attention === "missing";
  const visibleQuote = missingQuote
    ? fleetCopy.priceMark.missingQuote
    : formatted;
  const valueClassName = cn(
    // Last mark is money-critical — keep ≥ text-sm (14 px) even in dense tables
    missingQuote ? "text-sm font-medium" : "font-mono text-sm tabular-nums",
    missingQuote
      ? "text-amber-700 dark:text-amber-400"
      : size === "sheet"
        ? "font-medium text-foreground"
        : "text-muted-foreground",
    className,
  );

  const priceNode = !presentation.applicable ? (
    <span className={valueClassName}>
      {missingQuote ? visibleQuote : <FormattedAmount text={formatted} />}
    </span>
  ) : (
    <Tooltip>
      <TooltipTrigger
        render={<span />}
        className={cn(
          valueClassName,
          "cursor-help rounded-sm underline-offset-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40",
          presentation.needsAttention && !missingQuote
            ? "underline decoration-dotted decoration-amber-600/55 dark:decoration-amber-400/50 hover:decoration-amber-600/80"
            : missingQuote
              ? undefined
              : "hover:underline hover:decoration-dotted hover:decoration-muted-foreground/40 focus-visible:underline focus-visible:decoration-dotted",
        )}
        aria-label={fleetCopy.priceMark.ariaWithDetail(
          visibleQuote,
          presentation.detailTitle,
        )}
        onClick={(event) => event.stopPropagation()}
        onPointerDown={(event) => event.stopPropagation()}
      >
        {missingQuote ? (
          visibleQuote
        ) : (
          <FormattedAmount text={formatted} announce={false} />
        )}
      </TooltipTrigger>
      <TooltipContent variant="panel" side="top">
        <p className="text-sm leading-snug text-foreground">
          {presentation.markLine}
        </p>
        {presentation.metaLine ? (
          <p
            className={cn(
              "captain-type-meta leading-snug",
              presentation.needsAttention
                ? "text-amber-700 dark:text-amber-400"
                : "text-muted-foreground",
            )}
          >
            {presentation.metaLine}
          </p>
        ) : null}
      </TooltipContent>
    </Tooltip>
  );

  if (attention !== "stale") return priceNode;

  return (
    <span className="inline-flex min-w-0 items-baseline gap-1.5">
      {priceNode}
      <span className="captain-type-meta shrink-0 font-medium text-amber-700 dark:text-amber-400">
        {fleetCopy.priceMark.staleQuote}
      </span>
    </span>
  );
}

/**
 * Mark freshness next to a last price.
 * - stack: two quiet lines (chart empty / open surfaces)
 * - hint: status dot + tooltip (snapshot rail — no age type in the grid)
 */
export function FleetLastPriceMarkDetail({
  priceUpdatedAt,
  priceFeedStatus,
  assetClass,
  pricingTicker,
  className,
  layout = "stack",
}: {
  priceUpdatedAt: string | null;
  priceFeedStatus: PriceFeedStatus;
  assetClass: string;
  pricingTicker?: string | null;
  className?: string;
  layout?: "stack" | "hint";
}) {
  const presentation = usePriceMarkPresentation({
    priceUpdatedAt,
    priceFeedStatus,
    assetClass,
    pricingTicker,
  });

  if (!presentation.applicable) return null;

  if (layout === "hint") {
    const tone = priceMarkStatusTone(presentation, priceFeedStatus);
    return (
      <Tooltip>
        <TooltipTrigger
          render={<span />}
          className={cn(
            "captain-focus-ring relative inline-flex size-4 shrink-0 items-center justify-center rounded-sm",
            "before:absolute before:inset-[-12px] before:content-['']",
            className,
          )}
          aria-label={presentation.detailTitle}
          onClick={(event) => event.stopPropagation()}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <CaptainStatusDot tone={tone} />
        </TooltipTrigger>
        <TooltipContent variant="panel" side="top">
          <p className="text-sm leading-snug text-foreground">
            {presentation.markLine}
          </p>
          {presentation.metaLine ? (
            <p
              className={cn(
                "captain-type-meta leading-snug",
                presentation.needsAttention
                  ? "text-amber-700 dark:text-amber-400"
                  : "text-muted-foreground",
              )}
            >
              {presentation.metaLine}
            </p>
          ) : null}
        </TooltipContent>
      </Tooltip>
    );
  }

  return (
    <div
      className={cn(
        "captain-type-meta max-w-[12.5rem] space-y-0.5 text-muted-foreground",
        presentation.needsAttention &&
          "text-amber-700/90 dark:text-amber-400/90",
        className,
      )}
      title={presentation.detailTitle}
    >
      <p className="leading-snug">{presentation.markLine}</p>
      {presentation.metaLine ? (
        <p className="leading-snug text-muted-foreground/80">
          {presentation.metaLine}
        </p>
      ) : null}
    </div>
  );
}

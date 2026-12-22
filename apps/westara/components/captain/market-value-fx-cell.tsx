"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import {
  FxReferenceNote,
  useFxRateInfoMap,
} from "@/components/captain/fleet/fx-reference-note";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useFleetCopy } from "@/hooks/use-fleet-copy";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { formatMoney } from "@/lib/captain/core/formatters";
import {
  ecbReferenceDateForRate,
  formatFleetFxTimestamp,
  formatFxRatePair,
  formatFxReferenceDate,
  fxRateInfoForCurrency,
  isNonBaseFleetCurrency,
  marketValueBalanceToneClass,
  normalizeFleetCurrency,
  shouldShowFxStaleLine,
  shouldShowMarketValueFxPending,
  shouldShowMarketValueFxTooltip,
} from "@/lib/captain/fleet/market-value-fx-shared";
import { cn } from "@/lib/utils";

function MarketValueFxTooltip({ children }: { children: ReactNode }) {
  return (
    <TooltipContent variant="panel" side="top">
      {children}
    </TooltipContent>
  );
}

type MarketValueFxCellProps = {
  marketValue: number | null;
  marketValueNative?: number | null;
  currency: string;
  fxRate?: number;
  baseCurrency?: string;
  fxAsOf?: string | null;
  fxStale?: boolean;
  className?: string;
  /** Gold accent for cash / BTC balance cells. */
  accent?: "default" | "gold";
};

export function MarketValueFxCell({
  marketValue,
  marketValueNative,
  currency,
  fxRate,
  baseCurrency = "EUR",
  fxAsOf,
  fxStale = false,
  className,
  accent = "default",
}: MarketValueFxCellProps) {
  const formatLocale = useFormatLocale();
  const fleetCopy = useFleetCopy();
  const tAccounts = useTranslations("accounts");
  const fxRateInfo = useFxRateInfoMap();
  const base = normalizeFleetCurrency(baseCurrency);
  const ccy = normalizeFleetCurrency(currency, base);
  const ownRate = fxRateInfoForCurrency(fxRateInfo, ccy, base);
  const fxReferenceDate = ecbReferenceDateForRate(ownRate);
  const rateMissing =
    marketValue == null &&
    isNonBaseFleetCurrency(ccy, base) &&
    (fxRate == null || !Number.isFinite(fxRate) || fxRate <= 0);
  if (rateMissing) {
    return (
      <span
        className={cn(
          "captain-type-meta font-normal text-muted-foreground",
          className,
        )}
      >
        {tAccounts("illiquid.fxMissing")}
      </span>
    );
  }
  const value = marketValue ?? 0;
  const formatted = formatMoney(value, base, true, formatLocale);

  const showFull = shouldShowMarketValueFxTooltip(
    ccy,
    base,
    marketValueNative,
    fxRate,
  );
  const showPending = shouldShowMarketValueFxPending(
    ccy,
    base,
    marketValueNative,
    fxRate,
  );

  const valueClassName = cn(
    // Money-critical primary: ≥14 px (text-sm) — not micro/chrome floors
    "font-mono text-sm font-semibold tabular-nums",
    marketValueBalanceToneClass(accent, value),
    className,
  );

  if (!showFull && !showPending) {
    return (
      <span className={valueClassName}>
        <FormattedAmount text={formatted} />
      </span>
    );
  }

  const triggerClassName = cn(
    valueClassName,
    "cursor-help rounded-sm underline decoration-dotted decoration-muted-foreground/50 underline-offset-2 transition-colors hover:decoration-foreground/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40",
  );

  if (showPending) {
    const pendingAria = fleetCopy.fxTooltip.ariaPending(formatted, ccy, base);
    return (
      <Tooltip>
        <TooltipTrigger
          render={<span />}
          className={triggerClassName}
          aria-label={pendingAria}
          onClick={(event) => event.stopPropagation()}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <FormattedAmount text={formatted} announce={false} />
        </TooltipTrigger>
        <MarketValueFxTooltip>
          <p className="font-mono text-sm font-semibold tabular-nums text-foreground">
            {ccy}
          </p>
          <p className="captain-type-meta text-muted-foreground">
            {fleetCopy.fxTooltip.pending}
          </p>
        </MarketValueFxTooltip>
      </Tooltip>
    );
  }

  // showFull — native + rate guaranteed by shouldShowMarketValueFxTooltip
  const nativeLabel = formatMoney(
    marketValueNative as number,
    ccy,
    true,
    formatLocale,
  );
  const pair = formatFxRatePair(ccy, base, fxRate as number, formatLocale);
  const rateLine = fleetCopy.fxTooltip.rateLine(
    pair.native,
    pair.rateLabel,
    pair.base,
  );
  const asOfLabel = formatFleetFxTimestamp(fxAsOf, formatLocale);
  const referenceLabel = formatFxReferenceDate(fxReferenceDate, formatLocale);
  const baseAriaLabel = fleetCopy.fxTooltip.ariaFull(
    formatted,
    base,
    nativeLabel,
    rateLine,
  );
  const ariaLabel = referenceLabel
    ? `${baseAriaLabel}. ${fleetCopy.fxTooltip.ecbReference(referenceLabel)}. ${fleetCopy.fxTooltip.ecbAttribution}`
    : baseAriaLabel;
  const showStale = shouldShowFxStaleLine(fxStale, ownRate);

  return (
    <Tooltip>
      <TooltipTrigger
        render={<span />}
        className={triggerClassName}
        aria-label={ariaLabel}
        onClick={(event) => event.stopPropagation()}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <FormattedAmount text={formatted} announce={false} />
      </TooltipTrigger>
      <MarketValueFxTooltip>
        <p className="font-mono text-sm font-semibold tabular-nums text-foreground">
          <FormattedAmount text={nativeLabel} />
        </p>
        <p className="captain-type-meta font-mono tabular-nums text-muted-foreground">
          {rateLine}
        </p>
        {fxReferenceDate ? (
          <p>
            <FxReferenceNote date={fxReferenceDate} />
          </p>
        ) : null}
        {asOfLabel || showStale ? (
          <p
            className={cn(
              "captain-type-meta",
              showStale
                ? "text-amber-700 dark:text-amber-400"
                : "text-muted-foreground",
            )}
          >
            {showStale ? fleetCopy.fxTooltip.stale : null}
            {showStale && asOfLabel ? " · " : null}
            {asOfLabel
              ? fleetCopy.fxTooltip.asOf(asOfLabel)
              : showStale
                ? fleetCopy.fxTooltip.staleRefreshHint
                : null}
          </p>
        ) : null}
      </MarketValueFxTooltip>
    </Tooltip>
  );
}

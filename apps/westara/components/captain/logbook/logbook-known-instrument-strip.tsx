"use client";

import { AlertTriangle, Check, ChevronRight, Radio } from "lucide-react";

import { Button } from "@/components/ui/button";
import { FormattedNumericText } from "@/components/ui/formatted-amount";
import { useInstrumentSetupCopy } from "@/hooks/use-instrument-setup-copy";
import { formatDate } from "@/lib/captain/core/formatters";
import { formatInstrumentIdsLine } from "@/lib/captain/core/identity-shared";
import { LOGBOOK_E2E } from "@/lib/captain/logbook/e2e-contract-shared";
import {
  instrumentFeedNeedsAttention,
  type UserInstrumentRow,
} from "@/lib/captain/pricing/instrument-shared";
import { cn } from "@/lib/utils";

type LogbookKnownInstrumentStripProps = {
  instrument: UserInstrumentRow;
  onConfigureFeed?: () => void;
  disabled?: boolean;
};

export function LogbookKnownInstrumentStrip({
  instrument,
  onConfigureFeed,
  disabled = false,
}: LogbookKnownInstrumentStripProps) {
  const copy = useInstrumentSetupCopy();
  const needsAttention = instrumentFeedNeedsAttention(
    instrument.priceFeedStatus,
  );
  const verifiedLabel = instrument.quoteVerifiedAt
    ? copy.stripVerified(formatDate(instrument.quoteVerifiedAt))
    : copy.stripNotVerified;
  const idsLine = formatInstrumentIdsLine({
    wkn: instrument.wkn,
    isin: instrument.isin,
  });

  return (
    <div
      data-testid={LOGBOOK_E2E.knownInstrumentStrip}
      className={cn(
        "flex flex-col gap-2 rounded-xl border px-3 py-3 transition-colors",
        needsAttention
          ? "border-amber-500/35 bg-amber-500/[0.06]"
          : "border-emerald-500/25 bg-emerald-500/[0.04]",
      )}
    >
      <div className="flex items-center gap-2.5">
        <div
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-lg",
            needsAttention
              ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
              : "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
          )}
          aria-hidden
        >
          {needsAttention ? (
            <AlertTriangle className="size-4" />
          ) : (
            <Check className="size-4" />
          )}
        </div>
        <p
          className={cn(
            "min-w-0 flex-1 text-xs font-medium",
            needsAttention
              ? "text-amber-800 dark:text-amber-300"
              : "text-emerald-800 dark:text-emerald-300",
          )}
        >
          {needsAttention ? copy.stripNeedsAttention : copy.stripConnected}
        </p>
        {onConfigureFeed ? (
          <Button
            type="button"
            variant={needsAttention ? "gold" : "outline"}
            size="sm"
            className={cn(
              "h-8 shrink-0 gap-1 px-2.5 text-xs",
              needsAttention &&
                "captain-bg-gold captain-bg-gold-hover captain-text-on-gold border-0",
            )}
            disabled={disabled}
            onClick={onConfigureFeed}
          >
            <Radio className="size-3.5" aria-hidden />
            {needsAttention ? copy.stripFix : copy.stripEdit}
            <ChevronRight className="size-3.5 opacity-60" aria-hidden />
          </Button>
        ) : null}
      </div>
      <div className="min-w-0 space-y-0.5">
        <p className="captain-type-meta text-pretty text-muted-foreground">
          <span className="text-muted-foreground/80">
            {copy.stripPriceListingPrefix}{" "}
          </span>
          <span className="font-mono text-foreground/90">
            {instrument.pricingTicker}
          </span>
          <span className="mx-1 text-border">·</span>
          {copy.feedStatusLabel(instrument.priceFeedStatus)}
          <span className="mx-1 text-border">·</span>
          <FormattedNumericText text={verifiedLabel} />
        </p>
        {idsLine ? (
          <p className="captain-type-meta text-pretty font-mono text-muted-foreground/80">
            {idsLine}
          </p>
        ) : null}
      </div>
    </div>
  );
}

type LogbookMissingInstrumentStripProps = {
  /** Optional draft IDs already chosen for this trade (create / new symbol). */
  isin?: string | null;
  wkn?: string | null;
  pricingTicker?: string | null;
  onSetup: () => void;
  disabled?: boolean;
};

/**
 * Quiet CTA when the symbol has no `user_instruments` row yet.
 * Draft ISIN/WKN/listing stay on the trade payload until save.
 */
export function LogbookMissingInstrumentStrip({
  isin,
  wkn,
  pricingTicker,
  onSetup,
  disabled = false,
}: LogbookMissingInstrumentStripProps) {
  const copy = useInstrumentSetupCopy();
  const idsLine = formatInstrumentIdsLine({ wkn, isin });
  /** Green only when ISIN/WKN are set — default listing tickers alone stay amber. */
  const hasIds = Boolean(idsLine);
  const listing = pricingTicker?.trim() ?? "";

  return (
    <div
      data-testid={LOGBOOK_E2E.missingInstrumentStrip}
      className={cn(
        "flex flex-col gap-2 rounded-xl border px-3 py-3 transition-colors",
        hasIds
          ? "border-emerald-500/25 bg-emerald-500/[0.04]"
          : "border-amber-500/35 bg-amber-500/[0.06]",
      )}
    >
      <div className="flex items-center gap-2.5">
        <div
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-lg",
            hasIds
              ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
              : "bg-amber-500/15 text-amber-600 dark:text-amber-400",
          )}
          aria-hidden
        >
          {hasIds ? (
            <Check className="size-4" />
          ) : (
            <AlertTriangle className="size-4" />
          )}
        </div>
        <p
          className={cn(
            "min-w-0 flex-1 text-xs font-medium",
            hasIds
              ? "text-emerald-800 dark:text-emerald-300"
              : "text-amber-800 dark:text-amber-300",
          )}
        >
          {hasIds ? copy.stripDraftReady : copy.stripMissing}
        </p>
        <Button
          type="button"
          variant={hasIds ? "outline" : "gold"}
          size="sm"
          className={cn(
            "h-8 shrink-0 gap-1 px-2.5 text-xs",
            !hasIds &&
              "captain-bg-gold captain-bg-gold-hover captain-text-on-gold border-0",
          )}
          disabled={disabled}
          onClick={onSetup}
        >
          <Radio className="size-3.5" aria-hidden />
          {hasIds ? copy.stripEdit : copy.stripSetup}
          <ChevronRight className="size-3.5 opacity-60" aria-hidden />
        </Button>
      </div>
      <div className="min-w-0 space-y-0.5">
        <p className="captain-type-meta text-pretty text-muted-foreground">
          {listing ? (
            <>
              <span className="text-muted-foreground/80">
                {copy.stripPriceListingPrefix}{" "}
              </span>
              <span className="font-mono text-foreground/90">{listing}</span>
            </>
          ) : (
            copy.stripMissingHint
          )}
        </p>
        {idsLine ? (
          <p className="captain-type-meta text-pretty font-mono text-muted-foreground/80">
            {idsLine}
          </p>
        ) : null}
      </div>
    </div>
  );
}

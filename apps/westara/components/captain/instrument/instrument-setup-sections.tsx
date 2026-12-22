"use client";

import { Check, ChevronDown, Loader2, Zap } from "lucide-react";
import { InstrumentIsinSuggest } from "@/components/captain/instrument/instrument-isin-suggest";
import { IsinFieldMark } from "@/components/captain/instrument/isin-field-mark";
import {
  formatListingCurrencyLine,
  INSTRUMENT_SETUP_FIELD_STACK,
  INSTRUMENT_SETUP_IDENTIFIER_INPUT_PROPS,
  INSTRUMENT_SETUP_INPUT_CLASS,
  INSTRUMENT_SETUP_SELECT_CLASS,
  type QuoteTestState,
} from "@/components/captain/instrument-setup-ui-shared";
import { Button } from "@/components/ui/button";
import {
  FormattedAmount,
  FormattedNumericText,
} from "@/components/ui/formatted-amount";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useFormatLocale } from "@/hooks/use-format-locale";
import type { InstrumentSetupCopy } from "@/hooks/use-instrument-setup-copy";
import { formatEur } from "@/lib/captain/core/formatters";
import { formatInstrumentIdsLine } from "@/lib/captain/core/identity-shared";
import type { AssetClass } from "@/lib/captain/core/types";
import { applyIsinSuggestion } from "@/lib/captain/pricing/instrument-isin-suggest-shared";
import {
  buildFeedMarkSoftNoteSpecs,
  formatListingExchangeLabel,
  type InstrumentListingSearchResult,
} from "@/lib/captain/pricing/instrument-search-shared";
import {
  DEFAULT_EU_VENUE,
  EU_VENUE_OPTIONS,
  type InstrumentSetupInlineIssue,
  type InstrumentSetupValues,
  normalizeEuPricingTicker,
  normalizePricingTicker,
} from "@/lib/captain/pricing/instrument-shared";
import { parsePublishedIsin } from "@/lib/captain/pricing/isin-check-digit-shared";
import { cn } from "@/lib/utils";

const FIELD_STACK = INSTRUMENT_SETUP_FIELD_STACK;
const INPUT_CLASS = INSTRUMENT_SETUP_INPUT_CLASS;
const SELECT_CLASS = INSTRUMENT_SETUP_SELECT_CLASS;
const IDENTIFIER_INPUT_PROPS = INSTRUMENT_SETUP_IDENTIFIER_INPUT_PROPS;

function CurrencyBadge({ code }: { code: string }) {
  return (
    <span className="rounded-full border border-border/60 bg-muted/30 px-1.5 py-0.5 font-mono text-xs font-medium tracking-wide text-muted-foreground">
      {code}
    </span>
  );
}

export function InstrumentListingSearchResults({
  results,
  copy,
  disabled,
  isEuEquity,
  assetClass,
  selectedTicker,
  firstEuEurIndex,
  onSelect,
}: {
  results: InstrumentListingSearchResult[];
  copy: InstrumentSetupCopy;
  disabled?: boolean;
  isEuEquity: boolean;
  assetClass: AssetClass;
  selectedTicker: string;
  firstEuEurIndex: number;
  onSelect: (result: InstrumentListingSearchResult) => void;
}) {
  if (!results.length) return null;
  return (
    <ul
      className="max-h-56 space-y-1.5 overflow-y-auto"
      aria-label={copy.searchResultsAria}
    >
      {results.map((result, index) => {
        const exchangeLabel = formatListingExchangeLabel(result.exchange);
        const resultTicker =
          isEuEquity || assetClass === "etf"
            ? normalizeEuPricingTicker(result.pricingTicker || result.symbol)
            : normalizePricingTicker(result.pricingTicker || result.symbol);
        const isSelected =
          resultTicker === selectedTicker ||
          normalizePricingTicker(result.symbol) === selectedTicker ||
          normalizeEuPricingTicker(result.symbol) === selectedTicker;
        const currencyCode = result.currency?.trim().toUpperCase() || null;
        const showRecommended =
          index === firstEuEurIndex && firstEuEurIndex >= 0 && !isSelected;
        return (
          <li key={result.symbol}>
            <button
              type="button"
              className={cn(
                "flex w-full items-start gap-3 rounded-xl border px-3.5 py-3 text-left transition-[border-color,background-color] duration-200 motion-reduce:transition-none",
                "captain-focus-ring border-border/50 bg-card/40 hover:border-border hover:bg-muted/20",
                isSelected &&
                  "border-[var(--captain-gold)]/45 bg-[var(--captain-gold)]/[0.06]",
              )}
              disabled={disabled}
              onClick={() => onSelect(result)}
            >
              <span
                className={cn(
                  "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border text-xs",
                  isSelected
                    ? "border-[var(--captain-gold)] bg-[var(--captain-gold)] text-[var(--captain-on-gold,var(--background))]"
                    : "border-border/70 text-transparent",
                )}
                aria-hidden
              >
                <Check className="size-3" strokeWidth={2.5} />
              </span>
              <span className="min-w-0 flex-1 space-y-0.5">
                <span className="flex flex-wrap items-center gap-2">
                  <span
                    className="font-mono text-sm font-medium text-foreground"
                    translate="no"
                  >
                    {result.symbol}
                  </span>
                  {currencyCode ? <CurrencyBadge code={currencyCode} /> : null}
                  {result.isEu ? (
                    <span className="rounded-full border border-border/50 px-1.5 py-0.5 captain-type-meta text-muted-foreground">
                      {copy.chipEu}
                    </span>
                  ) : null}
                  {showRecommended ? (
                    <span className="rounded-full border border-[var(--captain-gold)]/35 bg-[var(--captain-gold)]/10 px-1.5 py-0.5 text-xs font-medium text-[var(--captain-gold)]">
                      {copy.chipSuggested}
                    </span>
                  ) : null}
                </span>
                <span className="line-clamp-2 text-xs text-muted-foreground">
                  {result.name}
                  {exchangeLabel ? (
                    <>
                      <span className="text-border"> · </span>
                      {exchangeLabel}
                    </>
                  ) : null}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function InstrumentManualEuEntry({
  formId,
  copy,
  euListingInput,
  euVenue,
  knownEuVenue,
  combinedEuTicker,
  inlineError,
  disabled,
  onVenueChange,
  onListingChange,
  onListingBlur,
}: {
  formId: string;
  copy: InstrumentSetupCopy;
  euListingInput: string;
  euVenue: string;
  knownEuVenue: boolean;
  combinedEuTicker: string;
  inlineError: string | null;
  disabled?: boolean;
  onVenueChange: (venue: string) => void;
  onListingChange: (listing: string) => void;
  onListingBlur?: () => void;
}) {
  return (
    <details
      className="group border-t border-border/40 pt-4"
      open={inlineError != null ? true : undefined}
    >
      <summary className="flex cursor-pointer list-none items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/35 [&::-webkit-details-marker]:hidden">
        <span className="flex-1">{copy.orTypePriceListing}</span>
        <ChevronDown
          className="size-4 shrink-0 transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none"
          aria-hidden
        />
      </summary>
      <div className="mt-3 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className={cn(FIELD_STACK, "sm:order-2")}>
            <Label
              htmlFor={`${formId}-eu-symbol`}
              className="captain-field-label"
            >
              {copy.exchangeCode}
            </Label>
            <Input
              id={`${formId}-eu-symbol`}
              name="listingSymbol"
              value={euListingInput}
              onChange={(event) => onListingChange(event.target.value)}
              onBlur={onListingBlur}
              className={INPUT_CLASS}
              maxLength={32}
              disabled={disabled}
              aria-invalid={inlineError != null}
              placeholder={copy.euPlaceholder}
              {...IDENTIFIER_INPUT_PROPS}
            />
          </div>
          <div className={cn(FIELD_STACK, "sm:order-1")}>
            <Label
              htmlFor={`${formId}-eu-venue`}
              className="captain-field-label"
            >
              {copy.venue}
            </Label>
            <select
              id={`${formId}-eu-venue`}
              value={euVenue}
              onChange={(event) => onVenueChange(event.target.value)}
              disabled={disabled}
              className={SELECT_CLASS}
            >
              {!knownEuVenue && euVenue ? (
                <option value={euVenue}>{euVenue}</option>
              ) : null}
              {EU_VENUE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        {inlineError ? (
          <p role="alert" className="text-xs text-destructive">
            {inlineError}
          </p>
        ) : combinedEuTicker ? (
          <p className="text-xs text-muted-foreground">
            {copy.priceListingLabel}{" "}
            <span className="font-mono text-foreground/90" translate="no">
              {combinedEuTicker}
            </span>
          </p>
        ) : null}
      </div>
    </details>
  );
}

export function InstrumentSecurityIdsSection({
  formId,
  copy,
  values,
  open,
  inlineIssue,
  disabled,
  onPatch,
  displaySymbol,
  instrumentName,
}: {
  formId: string;
  copy: InstrumentSetupCopy;
  values: InstrumentSetupValues;
  open: boolean;
  inlineIssue: InstrumentSetupInlineIssue | null;
  disabled?: boolean;
  onPatch: (patch: Partial<InstrumentSetupValues>) => void;
  displaySymbol?: string;
  instrumentName?: string | null;
}) {
  const idsSummary = formatInstrumentIdsLine({
    wkn: values.wkn,
    isin: values.isin,
  });
  const idError =
    inlineIssue?.code === "invalid_isin" || inlineIssue?.code === "invalid_wkn"
      ? copy.setupIssue(inlineIssue)
      : null;
  // Only force-open when needed. Never pass open={false} — that permanently locks
  // <details> closed (no onToggle), so empty ISIN/WKN sections could not expand.
  const forceOpen = open || idError != null;
  return (
    <details
      className="group border-t border-border/40 pt-4"
      {...(forceOpen ? { open: true } : {})}
    >
      <summary className="flex cursor-pointer list-none items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/35 [&::-webkit-details-marker]:hidden">
        <span className="flex-1">{copy.idsTitle}</span>
        <span className="max-w-[50%] truncate font-mono text-xs text-muted-foreground/80">
          {idsSummary ?? copy.idsOptional}
        </span>
        <ChevronDown
          className="size-4 shrink-0 transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none"
          aria-hidden
        />
      </summary>
      <div className={cn(FIELD_STACK, "mt-3")}>
        <p className="text-xs text-muted-foreground">{copy.idsHelp}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className={FIELD_STACK}>
            <Label
              htmlFor={`${formId}-instrument-wkn`}
              className="captain-field-label"
            >
              {copy.wkn}
            </Label>
            <Input
              id={`${formId}-instrument-wkn`}
              name="wkn"
              value={values.wkn}
              onChange={(event) =>
                onPatch({ wkn: event.target.value.toUpperCase() })
              }
              className={INPUT_CLASS}
              maxLength={6}
              disabled={disabled}
              placeholder={copy.wknPlaceholder}
              aria-invalid={inlineIssue?.code === "invalid_wkn"}
              {...IDENTIFIER_INPUT_PROPS}
            />
          </div>
          <div className={FIELD_STACK}>
            <Label
              htmlFor={`${formId}-instrument-isin`}
              className="captain-field-label"
            >
              {copy.isin}
            </Label>
            <div className="relative">
              <Input
                id={`${formId}-instrument-isin`}
                name="isin"
                value={values.isin}
                onChange={(event) =>
                  onPatch({ isin: event.target.value.toUpperCase() })
                }
                className={cn(
                  INPUT_CLASS,
                  parsePublishedIsin(values.isin) && "pr-12",
                )}
                maxLength={12}
                disabled={disabled}
                placeholder={copy.isinPlaceholder}
                aria-invalid={inlineIssue?.code === "invalid_isin"}
                {...IDENTIFIER_INPUT_PROPS}
              />
              <span className="pointer-events-none absolute inset-y-0 right-1.5 flex items-center">
                <IsinFieldMark
                  key={values.isin}
                  isin={values.isin}
                  symbol={displaySymbol}
                  name={instrumentName}
                  wkn={values.wkn}
                  pricingTicker={values.pricingTicker}
                />
              </span>
            </div>
            <InstrumentIsinSuggest
              name={instrumentName}
              wkn={values.wkn}
              listing={values.pricingTicker}
              symbol={displaySymbol}
              currentIsin={values.isin}
              disabled={disabled}
              onApply={(suggestion) =>
                onPatch(applyIsinSuggestion(values, suggestion))
              }
            />
          </div>
        </div>
        {idError ? (
          <p role="alert" className="text-xs text-destructive">
            {idError}
          </p>
        ) : null}
      </div>
    </details>
  );
}

export function InstrumentQuoteBlock({
  copy,
  quoteTest,
  testing,
  canRunQuoteTest,
  inlineError,
  isEuEquity,
  displaySymbol,
  feedTargetLabel,
  values,
  disabled,
  onTest,
}: {
  copy: InstrumentSetupCopy;
  quoteTest: QuoteTestState | null;
  testing: boolean;
  canRunQuoteTest: boolean;
  inlineError: string | null;
  isEuEquity: boolean;
  displaySymbol: string;
  feedTargetLabel: string;
  values: InstrumentSetupValues;
  disabled?: boolean;
  onTest: () => void;
}) {
  const formatLocale = useFormatLocale();
  return (
    <div
      className={cn(
        "space-y-4 rounded-2xl border px-4 py-4 transition-[border-color,background-color] duration-200 motion-reduce:transition-none",
        quoteTest?.ok
          ? "border-emerald-500/30 bg-emerald-500/[0.05]"
          : quoteTest && !quoteTest.ok
            ? "border-destructive/30 bg-destructive/[0.03]"
            : "border-border/50 bg-muted/10",
      )}
    >
      {quoteTest?.ok && quoteTest.priceEur != null ? (
        <div className="space-y-2" aria-live="polite">
          <div className="space-y-1">
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-emerald-700/80 dark:text-emerald-300/80">
              {copy.markForFleet}
            </p>
            <p className="font-mono text-2xl font-medium tracking-tight tabular-nums text-foreground">
              <FormattedAmount
                text={formatEur(quoteTest.priceEur, true, formatLocale)}
                surface="hero"
              />
            </p>
            <p className="text-xs text-muted-foreground">
              {copy.portfolioValueEur}
              {quoteTest.resolvedTicker ? (
                <>
                  {" · "}
                  <span className="font-mono" translate="no">
                    {quoteTest.resolvedTicker}
                  </span>
                </>
              ) : null}
              {quoteTest.source ? ` · ${quoteTest.source}` : ""}
            </p>
          </div>
          {(() => {
            const listingLine = formatListingCurrencyLine(
              {
                nativeCurrency: quoteTest.nativeCurrency,
                priceNative: quoteTest.priceNative,
              },
              copy,
              formatLocale,
            );
            return listingLine ? (
              <p className="text-xs font-medium text-foreground/85">
                <FormattedNumericText text={listingLine} />
              </p>
            ) : null;
          })()}
          {buildFeedMarkSoftNoteSpecs({
            logbookSymbol: displaySymbol,
            feedTicker:
              quoteTest.resolvedTicker ||
              feedTargetLabel ||
              values.pricingTicker,
            nativeCurrency: quoteTest.nativeCurrency,
            portfolioCurrency: "EUR",
            assetClass: values.assetClass,
            isEuListing:
              quoteTest.nativeCurrency === "EUR" ||
              quoteTest.nativeCurrency === "EURX"
                ? true
                : quoteTest.nativeCurrency
                  ? false
                  : undefined,
          }).map((spec) => (
            <p
              key={spec.code}
              className={cn(
                "text-xs leading-relaxed",
                spec.tone === "caution"
                  ? "text-amber-800 dark:text-amber-200"
                  : "text-muted-foreground",
              )}
            >
              {copy.softNote(spec)}
            </p>
          ))}
          <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
            {copy.readyToSave}
          </p>
        </div>
      ) : quoteTest && !quoteTest.ok ? (
        <div className="space-y-2" aria-live="polite" role="alert">
          <p className="text-sm text-destructive">
            {quoteTest.error ?? copy.noQuote}
          </p>
          {isEuEquity ? (
            <p className="text-xs text-muted-foreground">
              {copy.tryAnotherListing}
            </p>
          ) : null}
        </div>
      ) : null}

      <Button
        type="button"
        variant={quoteTest?.ok ? "outline" : "gold"}
        className={cn(
          "captain-touch h-11 w-full gap-2",
          !quoteTest?.ok &&
            "captain-bg-gold captain-bg-gold-hover captain-text-on-gold",
        )}
        disabled={disabled || testing || !canRunQuoteTest || !!inlineError}
        onClick={() => void onTest()}
      >
        {testing ? (
          <Loader2 className="size-4 animate-spin" aria-hidden />
        ) : quoteTest?.ok ? (
          <Check className="size-4" aria-hidden />
        ) : (
          <Zap className="size-4" aria-hidden />
        )}
        {testing
          ? copy.testing
          : quoteTest?.ok
            ? copy.testAgain
            : copy.testLiveQuote}
      </Button>
    </div>
  );
}

// Re-export DEFAULT for section consumers that need venue list defaults.
export { DEFAULT_EU_VENUE };

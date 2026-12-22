"use client";

import { ChevronDown, Loader2, Search } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  InstrumentListingSearchResults,
  InstrumentManualEuEntry,
  InstrumentQuoteBlock,
  InstrumentSecurityIdsSection,
} from "@/components/captain/instrument-setup-sections";
import {
  guardedLinkClick,
  INSTRUMENT_SETUP_FIELD_STACK,
  INSTRUMENT_SETUP_IDENTIFIER_INPUT_PROPS,
  INSTRUMENT_SETUP_INPUT_CLASS,
  type InstrumentSetupFieldsProps,
  type QuoteTestState,
} from "@/components/captain/instrument-setup-ui-shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useInstrumentListingMarket } from "@/hooks/use-instrument-listing-market";
import { useInstrumentSetupCopy } from "@/hooks/use-instrument-setup-copy";
import { captainFetchResult } from "@/lib/api/captain-fetch-shared";
import { isBtcSymbol } from "@/lib/captain/bridge/treasury-shared";
import {
  buildListingSearchQuery,
  defaultListingSearchSeed,
  type InstrumentListingSearchResult,
  isDefaultEuListingGuess,
  listingDiffersFromLogbook,
} from "@/lib/captain/pricing/instrument-search-shared";
import {
  applyEuListingInput,
  applyInstrumentSetupPatch,
  canResolveInstrumentQuote,
  coerceBitcoinInstrumentSetup,
  DEFAULT_EU_VENUE,
  defaultInstrumentSetupValues,
  defaultPricingTicker,
  EU_VENUE_OPTIONS,
  effectiveInstrumentIsin,
  effectiveInstrumentWkn,
  euListingFieldValue,
  type InstrumentSetupValues,
  isValidEuPricingTicker,
  normalizeEuPricingTicker,
  normalizePricingTicker,
  parseEuPricingTicker,
  quoteTestStillAppliesToListing,
  resolveInstrumentSetupInlineIssue,
  retargetEuVenue,
} from "@/lib/captain/pricing/instrument-shared";
import {
  classifyIdentifier,
  isDerivativeYahooSymbol,
} from "@/lib/captain/pricing/pricing-ticker-shared";
import { isXbtForkSymbol } from "@/lib/captain/pricing/xbt-live-shared";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

const INPUT_CLASS = INSTRUMENT_SETUP_INPUT_CLASS;
const FIELD_STACK = INSTRUMENT_SETUP_FIELD_STACK;
const IDENTIFIER_INPUT_PROPS = INSTRUMENT_SETUP_IDENTIFIER_INPUT_PROPS;

export type { InstrumentSetupFieldsProps } from "@/components/captain/instrument-setup-ui-shared";

export function InstrumentSetupFields({
  formId,
  displaySymbol,
  values,
  onChange,
  onQuoteVerified,
  disabled = false,
  showIntro = true,
  onNavigateAway,
  instrumentName,
}: InstrumentSetupFieldsProps) {
  const copy = useInstrumentSetupCopy();
  const [testing, setTesting] = useState(false);
  const [quoteTest, setQuoteTest] = useState<QuoteTestState | null>(null);
  const [searchingListings, setSearchingListings] = useState(false);
  const [listingSearchResults, setListingSearchResults] = useState<
    InstrumentListingSearchResult[] | null
  >(null);
  const [listingSearchError, setListingSearchError] = useState<string | null>(
    null,
  );
  const lastAutoSearchSeed = useRef<string | null>(null);
  const quoteTestSeq = useRef(0);
  const listingSearchSeq = useRef(0);
  const listingTickerRef = useRef(values.pricingTicker);
  useEffect(() => {
    listingTickerRef.current = values.pricingTicker;
  }, [values.pricingTicker]);

  const clearListingChrome = useCallback(() => {
    quoteTestSeq.current += 1;
    setQuoteTest(null);
    setListingSearchResults(null);
    setListingSearchError(null);
    onQuoteVerified?.(false);
  }, [onQuoteVerified]);

  const inlineIssue = useMemo(
    () => resolveInstrumentSetupInlineIssue(values, displaySymbol),
    [values, displaySymbol],
  );
  const inlineError = useMemo(
    () => (inlineIssue ? copy.setupIssue(inlineIssue) : null),
    [copy, inlineIssue],
  );
  /** Listing-path errors only — ID format issues render under Security IDs. */
  const isIdFormatIssue =
    inlineIssue?.code === "invalid_isin" || inlineIssue?.code === "invalid_wkn";
  const listingInlineError = isIdFormatIssue ? null : inlineError;

  const suggestedTicker = useMemo(
    () => defaultPricingTicker(displaySymbol, values.assetClass),
    [displaySymbol, values.assetClass],
  );

  const showSuggestedTicker =
    values.assetClass !== "eu_equity" &&
    suggestedTicker.length > 0 &&
    normalizePricingTicker(values.pricingTicker) !== suggestedTicker;

  const isEuEquity = values.assetClass === "eu_equity";
  const isSearchableEquity =
    values.assetClass === "eu_equity" ||
    values.assetClass === "us_equity" ||
    values.assetClass === "etf";
  const displaySymbolKind = displaySymbol
    ? classifyIdentifier(displaySymbol)
    : null;
  const symbolIsBitcoin = isBtcSymbol(displaySymbol);
  const symbolIsXbt = isXbtForkSymbol(displaySymbol);
  const symbolIsWkn = displaySymbolKind === "wkn";
  const canRunQuoteTest = canResolveInstrumentQuote(displaySymbol, values);

  const searchSeed = useMemo(
    () =>
      defaultListingSearchSeed({
        instrumentName,
        displaySymbol,
        isin: values.isin || undefined,
        wkn:
          values.wkn ||
          (displaySymbolKind === "wkn" ? displaySymbol : undefined),
      }),
    [displaySymbol, displaySymbolKind, instrumentName, values.isin, values.wkn],
  );
  const [searchQuery, setSearchQuery] = useState(searchSeed);
  const [prevSearchSeed, setPrevSearchSeed] = useState(searchSeed);
  if (searchSeed !== prevSearchSeed) {
    setPrevSearchSeed(searchSeed);
    setSearchQuery(searchSeed);
  }
  const normalizedEuTicker = useMemo(
    () => normalizeEuPricingTicker(values.pricingTicker),
    [values.pricingTicker],
  );
  const euParts = useMemo(
    () => parseEuPricingTicker(normalizedEuTicker),
    [normalizedEuTicker],
  );
  const euListingInput = useMemo(
    () => euListingFieldValue(values.pricingTicker),
    [values.pricingTicker],
  );
  const [euVenue, setEuVenue] = useState(
    () => euParts.venue || DEFAULT_EU_VENUE,
  );

  const [prevDisplaySymbol, setPrevDisplaySymbol] = useState(displaySymbol);
  const [prevNormalizedEuTicker, setPrevNormalizedEuTicker] =
    useState(normalizedEuTicker);
  if (displaySymbol && displaySymbol !== prevDisplaySymbol) {
    setPrevDisplaySymbol(displaySymbol);
    setEuVenue(DEFAULT_EU_VENUE);
  }
  if (normalizedEuTicker && normalizedEuTicker !== prevNormalizedEuTicker) {
    setPrevNormalizedEuTicker(normalizedEuTicker);
    setEuVenue(euParts.venue || DEFAULT_EU_VENUE);
  } else if (!normalizedEuTicker && prevNormalizedEuTicker) {
    setPrevNormalizedEuTicker(normalizedEuTicker);
  }

  useEffect(() => {
    if (!symbolIsBitcoin) return;
    const coerced = coerceBitcoinInstrumentSetup(displaySymbol, values);
    if (
      coerced.assetClass === values.assetClass &&
      coerced.pricingTicker === values.pricingTicker &&
      coerced.isin === values.isin &&
      coerced.wkn === values.wkn &&
      coerced.coingeckoId === values.coingeckoId
    ) {
      return;
    }
    onChange(coerced);
  }, [displaySymbol, onChange, symbolIsBitcoin, values]);

  useEffect(() => {
    if (!symbolIsXbt) return;
    const coerced = defaultInstrumentSetupValues(displaySymbol);
    if (
      coerced.assetClass === values.assetClass &&
      coerced.pricingTicker === values.pricingTicker &&
      coerced.coingeckoId === values.coingeckoId
    ) {
      return;
    }
    onChange(coerced);
  }, [displaySymbol, onChange, symbolIsXbt, values]);

  const knownEuVenue = EU_VENUE_OPTIONS.some(
    (option) => option.value === euVenue,
  );

  const effectiveIsin = effectiveInstrumentIsin(displaySymbol, values);
  const effectiveWkn = effectiveInstrumentWkn(displaySymbol, values);

  const { patchInstrument, applyMarketInferFromListing, selectListingResult } =
    useInstrumentListingMarket({
      values,
      displaySymbol,
      onChange,
      onBeforeChange: clearListingChrome,
      searchQuery,
    });

  function onSelectListingResult(result: InstrumentListingSearchResult) {
    const next = selectListingResult(result, {
      effectiveIsin,
      effectiveWkn,
    });
    if (next.assetClass === "eu_equity" || next.assetClass === "etf") {
      const parts = parseEuPricingTicker(next.pricingTicker);
      setEuVenue(parts.venue || DEFAULT_EU_VENUE);
    }
    void runQuoteTest(next);
  }

  const searchListings = useCallback(
    async (queryOverride?: string) => {
      const typed = (queryOverride ?? searchQuery).trim();
      const fallback = buildListingSearchQuery({
        listingInput: euListingInput,
        instrumentName,
        displaySymbol,
        isin: effectiveIsin,
        wkn: effectiveWkn,
      });
      const query = typed.length >= 2 ? typed : fallback;
      if (query.length < 2) {
        setListingSearchError(copy.searchMinChars);
        setListingSearchResults(null);
        return;
      }

      const requestId = ++listingSearchSeq.current;
      await Promise.resolve();
      if (requestId !== listingSearchSeq.current) return;
      setListingSearchError(null);
      await withBusy(
        setSearchingListings,
        async () => {
          try {
            const params = new URLSearchParams({
              assetClass:
                values.assetClass === "us_equity" ||
                values.assetClass === "eu_equity" ||
                values.assetClass === "etf"
                  ? values.assetClass
                  : "eu_equity",
              q: query,
            });
            if (instrumentName?.trim())
              params.set("name", instrumentName.trim());
            if (effectiveIsin) params.set("isin", effectiveIsin);
            if (effectiveWkn) params.set("wkn", effectiveWkn);

            const searchResult = await captainFetchResult<{
              ok?: boolean;
              results?: InstrumentListingSearchResult[];
            }>(`/api/instruments/search?${params.toString()}`);
            if (requestId !== listingSearchSeq.current) return;
            if (!searchResult.ok) {
              setListingSearchError(searchResult.error || copy.searchFailed);
              return;
            }
            const results = searchResult.data?.results ?? [];
            if (!results.length) {
              setListingSearchResults(null);
              setListingSearchError(copy.searchNoResults(query));
              return;
            }
            setListingSearchResults(results);
          } catch (err) {
            if (requestId !== listingSearchSeq.current) return;
            setListingSearchError(
              err instanceof Error ? err.message : copy.searchFailed,
            );
          }
        },
        { shouldClear: () => requestId === listingSearchSeq.current },
      );
    },
    [
      copy,
      displaySymbol,
      effectiveIsin,
      effectiveWkn,
      euListingInput,
      instrumentName,
      searchQuery,
      values.assetClass,
    ],
  );

  function updateEuVenue(venue: string) {
    setEuVenue(venue);
    const hasListing =
      euListingInput.trim().length > 0 || normalizedEuTicker.length > 0;
    if (hasListing) {
      const pricingTicker = retargetEuVenue(values.pricingTicker, venue);
      patchInstrument({ pricingTicker });
      void runQuoteTest({ ...values, pricingTicker });
    }
  }

  function updateEuListing(listingInput: string) {
    patchInstrument(
      {
        pricingTicker: applyEuListingInput(listingInput, euVenue),
      },
      { skipMarketInfer: true },
    );
  }

  function commitEuListingInfer() {
    applyMarketInferFromListing();
  }

  async function runQuoteTest(setupOverride?: InstrumentSetupValues) {
    const setup = setupOverride ?? values;
    const seq = ++quoteTestSeq.current;
    if (resolveInstrumentSetupInlineIssue(setup, displaySymbol)) return;
    if (!canResolveInstrumentQuote(displaySymbol, setup)) return;

    setQuoteTest(null);
    onQuoteVerified?.(false);
    await withBusy(setTesting, async () => {
      try {
        const testResult = await captainFetchResult<{
          ok?: boolean;
          result?: QuoteTestState;
        }>("/api/instruments/test", {
          method: "POST",
          body: JSON.stringify({
            assetClass: setup.assetClass,
            pricingTicker: setup.pricingTicker.trim() || undefined,
            coingeckoId: setup.coingeckoId.trim() || null,
            displaySymbol,
            isin: effectiveInstrumentIsin(displaySymbol, setup) || null,
            wkn: effectiveInstrumentWkn(displaySymbol, setup) || null,
            name: instrumentName?.trim() || null,
          }),
        });
        if (quoteTestSeq.current !== seq) return;
        if (
          !quoteTestStillAppliesToListing(
            setup.pricingTicker,
            listingTickerRef.current,
          )
        ) {
          return;
        }
        if (!testResult.ok) {
          setQuoteTest({
            ok: false,
            priceEur: null,
            source: null,
            error: testResult.error || copy.quoteTestFailed,
          });
          onQuoteVerified?.(false);
          return;
        }
        const result = testResult.data?.result ?? {
          ok: false,
          priceEur: null,
          source: null,
          error: copy.noQuoteReturned,
        };
        setQuoteTest(result);
        if (result.ok && result.resolvedTicker) {
          const resolved = normalizePricingTicker(result.resolvedTicker);
          const current = normalizePricingTicker(setup.pricingTicker);
          const normalizedResolved =
            setup.assetClass === "eu_equity" || setup.assetClass === "etf"
              ? normalizeEuPricingTicker(resolved)
              : resolved;
          const resolvedIsDerivative = isDerivativeYahooSymbol(resolved);
          const resolvedIsValidEu =
            setup.assetClass !== "eu_equity" ||
            isValidEuPricingTicker(normalizedResolved);
          if (
            normalizedResolved &&
            normalizedResolved !== current &&
            !resolvedIsDerivative &&
            resolvedIsValidEu &&
            quoteTestStillAppliesToListing(
              setup.pricingTicker,
              listingTickerRef.current,
            )
          ) {
            // Patch via shared helper so Price listing updates never drop ISIN/WKN.
            onChange(
              applyInstrumentSetupPatch(
                setup,
                { pricingTicker: normalizedResolved },
                { displaySymbol, skipMarketInfer: true },
              ),
            );
          }
        }
        onQuoteVerified?.(result.ok, result);
      } catch (err) {
        if (quoteTestSeq.current !== seq) return;
        if (
          !quoteTestStillAppliesToListing(
            setup.pricingTicker,
            listingTickerRef.current,
          )
        ) {
          return;
        }
        setQuoteTest({
          ok: false,
          priceEur: null,
          source: null,
          error: err instanceof Error ? err.message : copy.quoteTestFailed,
        });
        onQuoteVerified?.(false);
      }
    });
  }

  const symbolLabel = displaySymbol || "this symbol";
  const listingDiffersFromLogbookLabel = useMemo(() => {
    if (!isEuEquity) return false;
    return listingDiffersFromLogbook(displaySymbol, normalizedEuTicker);
  }, [displaySymbol, isEuEquity, normalizedEuTicker]);

  const combinedEuTicker = normalizedEuTicker;
  const hasValidListing =
    isEuEquity &&
    Boolean(combinedEuTicker) &&
    isValidEuPricingTicker(combinedEuTicker);
  const hasValidTicker =
    values.pricingTicker.trim().length > 0 &&
    !isDerivativeYahooSymbol(values.pricingTicker);
  const listingStepDone =
    symbolIsBitcoin ||
    symbolIsXbt ||
    (isEuEquity ? hasValidListing : hasValidTicker);

  useEffect(() => {
    if (disabled || !isSearchableEquity || !searchSeed || searchSeed.length < 2)
      return;
    if (lastAutoSearchSeed.current === searchSeed) return;
    if (
      hasValidListing ||
      (hasValidTicker &&
        !isDefaultEuListingGuess(values.pricingTicker, displaySymbol))
    ) {
      return;
    }

    lastAutoSearchSeed.current = searchSeed;
    const timer = window.setTimeout(() => {
      void searchListings(searchSeed);
    }, 50);
    return () => window.clearTimeout(timer);
  }, [
    disabled,
    displaySymbol,
    hasValidListing,
    hasValidTicker,
    isSearchableEquity,
    searchListings,
    searchSeed,
    values.pricingTicker,
  ]);

  const sheetMode = !showIntro;
  const feedTargetLabel = symbolIsBitcoin
    ? "BTC"
    : isEuEquity
      ? combinedEuTicker
      : values.pricingTicker.trim().toUpperCase();

  const firstEuEurIndex =
    isEuEquity || values.assetClass === "etf"
      ? (listingSearchResults?.findIndex(
          (r) =>
            r.isEu &&
            (r.currency?.toUpperCase() === "EUR" || (!r.currency && r.isEu)),
        ) ?? -1)
      : -1;

  const selectedListingTicker = isEuEquity
    ? combinedEuTicker
    : values.pricingTicker.trim().toUpperCase();

  const openIds =
    Boolean(values.wkn.trim() || values.isin.trim()) ||
    symbolIsWkn ||
    displaySymbolKind === "isin";

  return (
    <div className={cn("space-y-6", sheetMode && "space-y-7")}>
      {showIntro ? (
        <p className="text-sm leading-relaxed text-muted-foreground">
          {copy.introConnectPrefix}{" "}
          <span
            className="font-mono font-medium text-foreground"
            translate="no"
          >
            {symbolLabel}
          </span>{" "}
          {copy.introConnectSuffix}{" "}
          <Link
            href="/help"
            className="text-[var(--captain-gold)] underline-offset-2 hover:underline"
            onClick={(event) => guardedLinkClick(event, onNavigateAway)}
          >
            {copy.introHelp}
          </Link>
        </p>
      ) : null}

      {symbolIsXbt ? (
        <div className="space-y-2">
          <p className="captain-type-label text-muted-foreground">
            {copy.btcFeedTitle}
          </p>
          <div className="rounded-2xl border border-border/50 bg-card/30 px-4 py-4">
            <p
              className="font-mono text-xl font-medium tracking-tight text-foreground"
              translate="no"
            >
              Bitcoin XBT
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {copy.xbtFeedBody}
            </p>
            <p className="mt-2 text-xs text-muted-foreground" role="status">
              {copy.xbtNoPrice}
            </p>
          </div>
        </div>
      ) : symbolIsBitcoin ? (
        <div className="space-y-2">
          <p className="captain-type-label text-muted-foreground">
            {copy.btcFeedTitle}
          </p>
          <div className="rounded-2xl border border-border/50 bg-card/30 px-4 py-4">
            <p
              className="font-mono text-xl font-medium tracking-tight text-foreground"
              translate="no"
            >
              Bitcoin BTC
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {copy.btcFeedBody}
            </p>
          </div>
        </div>
      ) : isSearchableEquity ? (
        <div className="space-y-4">
          <p className="text-xs text-muted-foreground">
            {copy.findListingDefaultHint}
          </p>

          <div className="flex gap-2">
            <div className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                id={`${formId}-listing-search`}
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void searchListings();
                  }
                }}
                type="search"
                className="captain-input captain-search-input captain-focus-ring h-11 pl-10"
                placeholder={copy.searchPlaceholder}
                disabled={disabled}
                autoComplete="off"
                spellCheck={false}
                aria-label={copy.searchAria}
              />
            </div>
            <Button
              type="button"
              variant={listingStepDone ? "outline" : "gold"}
              className={cn(
                "captain-touch h-11 shrink-0 gap-2 px-4",
                !listingStepDone &&
                  "captain-bg-gold captain-bg-gold-hover captain-text-on-gold",
              )}
              disabled={disabled}
              onClick={() => void searchListings()}
            >
              {searchingListings ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <Search className="size-4 sm:hidden" aria-hidden />
              )}
              <span className="hidden sm:inline">
                {searchingListings ? copy.searching : copy.searchButton}
              </span>
            </Button>
          </div>

          {listingSearchError ? (
            <p role="alert" className="text-sm text-destructive">
              {listingSearchError}
            </p>
          ) : null}

          {listingSearchResults?.length ? (
            <InstrumentListingSearchResults
              results={listingSearchResults}
              copy={copy}
              disabled={disabled}
              isEuEquity={isEuEquity}
              assetClass={values.assetClass}
              selectedTicker={selectedListingTicker}
              firstEuEurIndex={firstEuEurIndex}
              onSelect={onSelectListingResult}
            />
          ) : null}

          {listingStepDone && feedTargetLabel ? (
            <div className="rounded-2xl border border-border/50 bg-card/30 px-4 py-3.5">
              <p className="captain-type-label text-muted-foreground">
                {copy.priceListingLabel}
              </p>
              <p
                className="mt-1 font-mono text-xl font-medium tracking-tight text-foreground tabular-nums"
                translate="no"
              >
                {feedTargetLabel}
              </p>
              {listingDiffersFromLogbookLabel ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  {copy.symbolPricesFromListing(symbolLabel)}
                </p>
              ) : instrumentName ? (
                <p className="mt-1 truncate text-xs text-muted-foreground">
                  {instrumentName}
                </p>
              ) : null}
            </div>
          ) : null}

          {isEuEquity && isDerivativeYahooSymbol(combinedEuTicker) ? (
            <p role="alert" className="text-sm text-destructive">
              {copy.futuresError}
            </p>
          ) : null}

          {isEuEquity ? (
            <InstrumentManualEuEntry
              formId={formId}
              copy={copy}
              euListingInput={euListingInput}
              euVenue={euVenue}
              knownEuVenue={knownEuVenue}
              combinedEuTicker={combinedEuTicker}
              inlineError={listingInlineError}
              disabled={disabled}
              onVenueChange={updateEuVenue}
              onListingChange={updateEuListing}
              onListingBlur={commitEuListingInfer}
            />
          ) : (
            <details
              className="group border-t border-border/40 pt-4"
              open={listingInlineError != null ? true : undefined}
            >
              <summary className="flex cursor-pointer list-none items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/35 [&::-webkit-details-marker]:hidden">
                <span className="flex-1">{copy.orTypePriceListing}</span>
                <ChevronDown
                  className="size-4 shrink-0 transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none"
                  aria-hidden
                />
              </summary>
              <div className={cn(FIELD_STACK, "mt-3")}>
                <Label
                  htmlFor={`${formId}-pricing-ticker`}
                  className="captain-field-label"
                >
                  {copy.priceListingLabel}
                </Label>
                <Input
                  id={`${formId}-pricing-ticker`}
                  name="pricingTicker"
                  value={values.pricingTicker}
                  onChange={(event) =>
                    patchInstrument(
                      {
                        pricingTicker: event.target.value.toUpperCase(),
                      },
                      { skipMarketInfer: true },
                    )
                  }
                  onBlur={() => applyMarketInferFromListing()}
                  className={INPUT_CLASS}
                  maxLength={48}
                  disabled={disabled}
                  aria-invalid={listingInlineError != null}
                  placeholder={copy.usPlaceholder}
                  {...IDENTIFIER_INPUT_PROPS}
                />
                {listingInlineError ? (
                  <p role="alert" className="text-xs text-destructive">
                    {listingInlineError}
                  </p>
                ) : null}
                {showSuggestedTicker ? (
                  <button
                    type="button"
                    className="self-start text-xs font-mono text-[var(--captain-gold)] underline-offset-2 hover:underline"
                    disabled={disabled}
                    onClick={() =>
                      patchInstrument({ pricingTicker: suggestedTicker })
                    }
                  >
                    {copy.suggestedLabel(suggestedTicker)}
                  </button>
                ) : null}
              </div>
            </details>
          )}

          <InstrumentSecurityIdsSection
            formId={formId}
            copy={copy}
            values={values}
            open={openIds}
            inlineIssue={inlineIssue}
            disabled={disabled}
            onPatch={patchInstrument}
            displaySymbol={displaySymbol}
            instrumentName={instrumentName}
          />
        </div>
      ) : (
        <div className="space-y-4">
          <div className="space-y-1">
            <p className="captain-type-label text-muted-foreground">
              {copy.priceListingLabel}
            </p>
            <p className="text-sm text-muted-foreground">
              {copy.pricingHint(values.assetClass)}
            </p>
          </div>
          <div className={FIELD_STACK}>
            <Label
              htmlFor={`${formId}-pricing-ticker-fallback`}
              className="captain-field-label"
            >
              {copy.priceListingLabel}
            </Label>
            <Input
              id={`${formId}-pricing-ticker-fallback`}
              name="pricingTicker"
              value={values.pricingTicker}
              onChange={(event) =>
                patchInstrument(
                  {
                    pricingTicker: event.target.value.toUpperCase(),
                  },
                  { skipMarketInfer: true },
                )
              }
              onBlur={() => applyMarketInferFromListing()}
              className={INPUT_CLASS}
              maxLength={48}
              disabled={disabled}
              required
              {...IDENTIFIER_INPUT_PROPS}
            />
          </div>
          <InstrumentSecurityIdsSection
            formId={formId}
            copy={copy}
            values={values}
            open={openIds}
            inlineIssue={inlineIssue}
            disabled={disabled}
            onPatch={patchInstrument}
            displaySymbol={displaySymbol}
            instrumentName={instrumentName}
          />
        </div>
      )}

      {symbolIsXbt ? null : (
        <InstrumentQuoteBlock
          copy={copy}
          quoteTest={quoteTest}
          testing={testing}
          canRunQuoteTest={canRunQuoteTest}
          inlineError={inlineError}
          isEuEquity={isEuEquity}
          displaySymbol={displaySymbol}
          feedTargetLabel={feedTargetLabel}
          values={values}
          disabled={disabled}
          onTest={() => void runQuoteTest()}
        />
      )}
    </div>
  );
}

"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";

import type { AssetClass } from "@/lib/captain/core/types";
import type { FeedMarkSoftNoteSpec } from "@/lib/captain/pricing/instrument-search-shared";
import type { InstrumentSetupInlineIssue } from "@/lib/captain/pricing/instrument-shared";
import { formatMessage } from "@/lib/i18n/message-format";

/** Copy for Price listing setup (Symbol / Price listing / ISIN / WKN). */
export function useInstrumentSetupCopy() {
  const t = useTranslations("instrumentSetup");

  return useMemo(
    () => ({
      sheetTitle: t("sheetTitle"),
      sheetDescriptionBtc: t("sheetDescriptionBtc"),
      toastSaved: t("toastSaved"),
      toastSaveFailed: t("toastSaveFailed"),
      toastSaveFailedDefault: t("toastSaveFailedDefault"),
      cancel: t("cancel"),
      save: t("save"),
      saving: t("saving"),
      discardTitle: t("discardTitle"),
      discardDescription: t("discardDescription"),
      discardConfirm: t("discardConfirm"),
      badgeLive: t("badgeLive"),
      badgeDelayed: t("badgeDelayed"),
      badgeStale: t("badgeStale"),
      badgeNoFeed: t("badgeNoFeed"),
      badgeNa: t("badgeNa"),
      stripConnected: t("stripConnected"),
      stripNeedsAttention: t("stripNeedsAttention"),
      stripFix: t("stripFix"),
      stripEdit: t("stripEdit"),
      stripMissing: t("stripMissing"),
      stripMissingHint: t("stripMissingHint"),
      stripSetup: t("stripSetup"),
      stripDraftReady: t("stripDraftReady"),
      stripDone: t("stripDone"),
      stripVerified: (date: string) =>
        formatMessage(t.raw("stripVerified"), { date }),
      stripNotVerified: t("stripNotVerified"),
      stripPriceListingPrefix: t("stripPriceListingPrefix"),
      introConnectPrefix: t("introConnectPrefix"),
      introConnectSuffix: t("introConnectSuffix"),
      introHelp: t("introHelp"),
      ariaConfigureListing: (symbol: string) =>
        formatMessage(t.raw("ariaConfigureListing"), { symbol }),
      ariaFixListing: (symbol: string) =>
        formatMessage(t.raw("ariaFixListing"), { symbol }),
      feedStatusLabel: (status: string) => {
        switch (status) {
          case "live":
            return t("badgeLive");
          case "delayed":
            return t("badgeDelayed");
          case "stale":
            return t("badgeStale");
          case "unresolved":
            return t("badgeNoFeed");
          default:
            return t("badgeNa");
        }
      },
      btcFeedTitle: t("btcFeedTitle"),
      btcFeedBody: t("btcFeedBody"),
      xbtFeedBody: t("xbtFeedBody"),
      xbtNoPrice: t("xbtNoPrice"),
      findListingTitle: t("findListingTitle"),
      /** Kept for callers; same calm line as default (no WKN-only lecture). */
      findListingWknHint: (_symbol?: string) => t("findListingDefaultHint"),
      findListingDefaultHint: t("findListingDefaultHint"),
      searchPlaceholder: t("searchPlaceholder"),
      searchAria: t("searchAria"),
      searchButton: t("searchButton"),
      searching: t("searching"),
      searchMinChars: t("searchMinChars"),
      searchFailed: t("searchFailed"),
      searchNoResults: (query: string) =>
        formatMessage(t.raw("searchNoResults"), { query }),
      searchResultsAria: t("searchResultsAria"),
      chipEu: t("chipEu"),
      chipSuggested: t("chipSuggested"),
      priceListingLabel: t("priceListingLabel"),
      symbolPricesFromListing: (symbol: string) =>
        formatMessage(t.raw("symbolPricesFromListing"), { symbol }),
      futuresError: t("futuresError"),
      orTypePriceListing: t("orTypePriceListing"),
      exchangeCode: t("exchangeCode"),
      venue: t("venue"),
      listingMarket: t("listingMarket"),
      listingMarketAuto: (value: string) =>
        formatMessage(t.raw("listingMarketAuto"), {
          market: (() => {
            switch (value) {
              case "us_equity":
                return t("optionUsListed");
              case "eu_equity":
                return t("optionEuropeListed");
              case "etf":
                return t("optionEtf");
              case "bitcoin":
                return t("optionBitcoin");
              default:
                return value;
            }
          })(),
        }),
      optionUsListed: t("optionUsListed"),
      optionEuropeListed: t("optionEuropeListed"),
      optionEtf: t("optionEtf"),
      idsTitle: t("idsTitle"),
      idsOptional: t("idsOptional"),
      idsHelp: t("idsHelp"),
      wkn: t("wkn"),
      isin: t("isin"),
      wknPlaceholder: t("wknPlaceholder"),
      isinPlaceholder: t("isinPlaceholder"),
      isinSuggest: t("isinSuggest"),
      isinSuggesting: t("isinSuggesting"),
      isinSuggestCatalog: (isin: string) =>
        formatMessage(t.raw("isinSuggestCatalog"), { isin }),
      isinSuggestGrok: (isin: string) =>
        formatMessage(t.raw("isinSuggestGrok"), { isin }),
      isinSuggestApply: t("isinSuggestApply"),
      isinSuggestDismiss: t("isinSuggestDismiss"),
      isinSuggestNone: t("isinSuggestNone"),
      isinSuggestNeedIdentity: t("isinSuggestNeedIdentity"),
      isinSuggestUnavailable: t("isinSuggestUnavailable"),
      isinSuggestFailed: t("isinSuggestFailed"),
      isinSuggestDisclosure: t("isinSuggestDisclosure"),
      markForFleet: t("markForFleet"),
      portfolioValueEur: t("portfolioValueEur"),
      readyToSave: t("readyToSave"),
      noQuote: t("noQuote"),
      tryAnotherListing: t("tryAnotherListing"),
      confirmBtc: t("confirmBtc"),
      confirmListing: t("confirmListing"),
      pickListingFirst: t("pickListingFirst"),
      enterTickerFirst: t("enterTickerFirst"),
      testLiveQuote: t("testLiveQuote"),
      testAgain: t("testAgain"),
      testing: t("testing"),
      exchangeCurrencyEur: t("exchangeCurrencyEur"),
      exchangeCurrencyCode: (code: string) =>
        formatMessage(t.raw("exchangeCurrencyCode"), { code }),
      exchangeNative: (amount: string, currency: string) =>
        formatMessage(t.raw("exchangeNative"), { amount, currency }),
      suggestedLabel: (ticker: string) =>
        formatMessage(t.raw("useSuggested"), { ticker }),
      usPlaceholder: t("usPlaceholder"),
      euPlaceholder: t("euPlaceholder"),
      quoteTestFailed: t("quoteTestFailed"),
      noQuoteReturned: t("noQuoteReturned"),
      pricingHint: (assetClass: AssetClass) => {
        switch (assetClass) {
          case "bitcoin":
            return t("hintBitcoin");
          case "eu_equity":
            return t("hintEu");
          case "etf":
            return t("hintEtf");
          case "us_equity":
            return t("hintUs");
          case "cash":
            return t("hintCash");
          default:
            return t("hintDefault");
        }
      },
      setupIssue: (issue: InstrumentSetupInlineIssue) => {
        switch (issue.code) {
          case "symbol_required":
            return t("errSymbolRequired");
          case "cash_no_feed":
            return t("errCashNoFeed");
          case "wkn_needs_search":
            return formatMessage(t.raw("errWknNeedsSearch"), {
              symbol: issue.symbol,
            });
          case "price_listing_required":
            return t("errPriceListingRequired");
          case "wkn_isin_not_listing":
            return formatMessage(t.raw("errWknIsinNotListing"), {
              local: issue.local,
            });
          case "eu_venue_format":
            return t("errEuVenueFormat");
          case "invalid_isin":
            return t("errInvalidIsin");
          case "invalid_wkn":
            return t("errInvalidWkn");
        }
      },
      softNote: (spec: FeedMarkSoftNoteSpec) => {
        switch (spec.code) {
          case "symbol_listing_diff":
            return formatMessage(t.raw("noteSymbolListingDiff"), {
              symbol: spec.symbol,
              listing: spec.listing,
            });
          case "fx_listing":
            return formatMessage(t.raw("noteFxListing"), {
              listingCcy: spec.listingCcy,
              portfolio: spec.portfolio,
            });
          case "non_eu_listing":
            return t("noteNonEuListing");
        }
      },
    }),
    [t],
  );
}

export type InstrumentSetupCopy = ReturnType<typeof useInstrumentSetupCopy>;

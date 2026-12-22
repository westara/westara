"use client";

/**
 * Listing-market controller for Price listing setup.
 * Owns draft ticker (blur-before-re-render) + patch / search-pick helpers.
 */

import { useCallback, useRef } from "react";

import { idsFromListingContext } from "@/lib/captain/core/identity-shared";
import type { InstrumentListingSearchResult } from "@/lib/captain/pricing/instrument-search-shared";
import {
  applyInstrumentSetupPatch,
  applyListingSearchPick,
  type InstrumentSetupValues,
  withInferredListingMarket,
} from "@/lib/captain/pricing/instrument-shared";

export type UseInstrumentListingMarketArgs = {
  values: InstrumentSetupValues;
  displaySymbol: string;
  onChange: (values: InstrumentSetupValues) => void;
  /** Clear quote test / search chrome before mutating values. */
  onBeforeChange?: () => void;
  searchQuery?: string;
};

export function useInstrumentListingMarket({
  values,
  displaySymbol,
  onChange,
  onBeforeChange,
  searchQuery = "",
}: UseInstrumentListingMarketArgs) {
  const listingDraftRef = useRef(values.pricingTicker);

  const patchInstrument = useCallback(
    (
      patch: Partial<InstrumentSetupValues>,
      options?: { skipMarketInfer?: boolean },
    ) => {
      onBeforeChange?.();
      const next = applyInstrumentSetupPatch(values, patch, {
        displaySymbol,
        skipMarketInfer: options?.skipMarketInfer,
      });
      if (patch.pricingTicker !== undefined) {
        listingDraftRef.current = next.pricingTicker;
      }
      onChange(next);
    },
    [displaySymbol, onBeforeChange, onChange, values],
  );

  const applyMarketInferFromListing = useCallback(() => {
    const base: InstrumentSetupValues = {
      ...values,
      pricingTicker: listingDraftRef.current || values.pricingTicker,
    };
    const next = withInferredListingMarket(base, { displaySymbol });
    if (
      next.assetClass === values.assetClass &&
      next.pricingTicker === values.pricingTicker
    ) {
      return;
    }
    onBeforeChange?.();
    onChange(next);
  }, [displaySymbol, onBeforeChange, onChange, values]);

  const selectListingResult = useCallback(
    (
      result: InstrumentListingSearchResult,
      idsContext: {
        effectiveIsin: string;
        effectiveWkn: string;
      },
    ) => {
      onBeforeChange?.();
      const ids = idsFromListingContext({
        searchQuery,
        displaySymbol,
        isin: values.isin,
        wkn: values.wkn,
        effectiveIsin: idsContext.effectiveIsin,
        effectiveWkn: idsContext.effectiveWkn,
      });
      const next = applyListingSearchPick(values, result, {
        displaySymbol,
        isin: ids.isin,
        wkn: ids.wkn,
      });
      listingDraftRef.current = next.pricingTicker;
      onChange(next);
      return next;
    },
    [displaySymbol, onBeforeChange, onChange, searchQuery, values],
  );

  return {
    patchInstrument,
    applyMarketInferFromListing,
    selectListingResult,
  };
}

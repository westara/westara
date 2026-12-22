"use client";

import { useCaptainBaseCurrencyContext } from "@/providers/captain-base-currency-provider";

/** Portfolio reporting currency (`profiles.base_currency`). Defaults to EUR. */
export function useBaseCurrency(): string {
  return useCaptainBaseCurrencyContext();
}

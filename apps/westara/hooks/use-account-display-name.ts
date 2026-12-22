"use client";

import { useLocale } from "next-intl";
import { useCallback } from "react";

import { localizedGenericBankProductName } from "@/lib/captain/accounts/generic-bank-product-label-shared";

/** Visible account title. Generic German product names become English kinds. */
export function useAccountDisplayName() {
  const locale = useLocale();
  return useCallback(
    (name: string) => localizedGenericBankProductName(name, locale),
    [locale],
  );
}

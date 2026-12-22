"use client";

import { createContext, type ReactNode, useContext } from "react";

import {
  DEFAULT_PORTFOLIO_BASE,
  normalizeCurrencyCode,
} from "@/lib/captain/fx/fx-shared";

const CaptainBaseCurrencyContext = createContext<string>(
  DEFAULT_PORTFOLIO_BASE,
);

type CaptainBaseCurrencyProviderProps = {
  children: ReactNode;
  currency?: string | null;
};

export function CaptainBaseCurrencyProvider({
  children,
  currency,
}: CaptainBaseCurrencyProviderProps) {
  const value = normalizeCurrencyCode(currency ?? "") || DEFAULT_PORTFOLIO_BASE;
  return (
    <CaptainBaseCurrencyContext.Provider value={value}>
      {children}
    </CaptainBaseCurrencyContext.Provider>
  );
}

export function useCaptainBaseCurrencyContext(): string {
  return useContext(CaptainBaseCurrencyContext);
}

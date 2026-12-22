"use client";

import { createContext, type ReactNode, useContext } from "react";

const CaptainReportsAccessContext = createContext(false);

/**
 * Server-resolved Berichte access (Solo / Familie / signup trial, or any
 * non-SaaS deployment). Keeps sidebar, palette and import links in sync on
 * first paint. Default `false` = fail-closed outside the provider tree.
 */
export function CaptainReportsAccessProvider({
  allowed,
  children,
}: {
  allowed: boolean;
  children: ReactNode;
}) {
  return (
    <CaptainReportsAccessContext.Provider value={allowed}>
      {children}
    </CaptainReportsAccessContext.Provider>
  );
}

export function useReportsAccess(): boolean {
  return useContext(CaptainReportsAccessContext);
}

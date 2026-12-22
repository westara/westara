"use client";

import { createContext, type ReactNode, useContext } from "react";

const CaptainPortemonnaieNavContext = createContext(false);

export function CaptainPortemonnaieNavProvider({
  enabled,
  children,
}: {
  enabled: boolean;
  children: ReactNode;
}) {
  return (
    <CaptainPortemonnaieNavContext.Provider value={enabled}>
      {children}
    </CaptainPortemonnaieNavContext.Provider>
  );
}

export function usePortemonnaieNavEnabled(): boolean {
  return useContext(CaptainPortemonnaieNavContext);
}

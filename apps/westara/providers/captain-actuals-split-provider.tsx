"use client";

import { createContext, type ReactNode, useContext, useMemo } from "react";

import { parseActualsSplitEnabled } from "@/lib/captain/budget/budget-split-shared";

const DEFAULT_ACTUALS_SPLIT_ENABLED = parseActualsSplitEnabled(undefined);

type CaptainActualsSplitContextValue = {
  actualsSplitEnabled: boolean;
};

const CaptainActualsSplitContext =
  createContext<CaptainActualsSplitContextValue | null>(null);

export function CaptainActualsSplitProvider({
  children,
  initialEnabled = DEFAULT_ACTUALS_SPLIT_ENABLED,
}: {
  children: ReactNode;
  initialEnabled?: boolean | null;
}) {
  const value = useMemo(
    () => ({
      actualsSplitEnabled: initialEnabled !== false,
    }),
    [initialEnabled],
  );

  return (
    <CaptainActualsSplitContext.Provider value={value}>
      {children}
    </CaptainActualsSplitContext.Provider>
  );
}

export function useCaptainActualsSplit(): CaptainActualsSplitContextValue {
  const context = useContext(CaptainActualsSplitContext);
  if (!context) {
    return { actualsSplitEnabled: DEFAULT_ACTUALS_SPLIT_ENABLED };
  }
  return context;
}

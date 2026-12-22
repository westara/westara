"use client";

import {
  createContext,
  type ReactNode,
  useContext,
  useMemo,
  useState,
} from "react";

import {
  DEFAULT_ILLIQUID_ENABLED,
  normalizeIlliquidEnabled,
} from "@/lib/captain/core/illiquid-preference-shared";

type CaptainIlliquidContextValue = {
  illiquidEnabled: boolean;
  setIlliquidEnabled: (next: boolean) => void;
};

const CaptainIlliquidContext =
  createContext<CaptainIlliquidContextValue | null>(null);

export function CaptainIlliquidProvider({
  children,
  initialEnabled = DEFAULT_ILLIQUID_ENABLED,
}: {
  children: ReactNode;
  initialEnabled?: boolean | null;
}) {
  const serverEnabled = normalizeIlliquidEnabled(initialEnabled);
  const [illiquidEnabled, setEnabled] = useState(serverEnabled);
  const [seenServerEnabled, setSeenServerEnabled] = useState(serverEnabled);
  // Layout re-reads the flag after router.refresh() (focus → Vermögen).
  if (serverEnabled !== seenServerEnabled) {
    setSeenServerEnabled(serverEnabled);
    setEnabled(serverEnabled);
  }

  const value = useMemo(
    () => ({
      illiquidEnabled,
      setIlliquidEnabled: (next: boolean) => {
        setEnabled(normalizeIlliquidEnabled(next));
      },
    }),
    [illiquidEnabled],
  );

  return (
    <CaptainIlliquidContext.Provider value={value}>
      {children}
    </CaptainIlliquidContext.Provider>
  );
}

export function useCaptainIlliquid(): CaptainIlliquidContextValue {
  const context = useContext(CaptainIlliquidContext);
  if (!context) {
    return {
      illiquidEnabled: DEFAULT_ILLIQUID_ENABLED,
      setIlliquidEnabled: () => {},
    };
  }
  return context;
}

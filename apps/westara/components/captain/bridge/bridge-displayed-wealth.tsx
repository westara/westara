"use client";

import {
  createContext,
  type ReactNode,
  useContext,
  useMemo,
  useState,
} from "react";

type BridgeDisplayedWealthContext = {
  total: number;
  setTotal: (total: number) => void;
};

const BridgeDisplayedWealthContext =
  createContext<BridgeDisplayedWealthContext | null>(null);

/**
 * The gold headline, Konten Netto, and the Allokation center share one total.
 * A fresher quote updates all three, instead of leaving a card on the snapshot.
 */
export function BridgeDisplayedWealthProvider({
  total,
  children,
}: {
  total: number;
  children: ReactNode;
}) {
  const [serverTotal, setServerTotal] = useState(total);
  const [liveTotal, setLiveTotal] = useState<number | null>(null);
  if (serverTotal !== total) {
    setServerTotal(total);
    setLiveTotal(null);
  }
  const value = useMemo(
    () => ({ total: liveTotal ?? serverTotal, setTotal: setLiveTotal }),
    [liveTotal, serverTotal],
  );
  return (
    <BridgeDisplayedWealthContext.Provider value={value}>
      {children}
    </BridgeDisplayedWealthContext.Provider>
  );
}

export function useBridgeDisplayedWealth(): number | null {
  return useContext(BridgeDisplayedWealthContext)?.total ?? null;
}

export function usePublishBridgeDisplayedWealth():
  | ((total: number) => void)
  | null {
  return useContext(BridgeDisplayedWealthContext)?.setTotal ?? null;
}

"use client";

import { useCallback, useSyncExternalStore } from "react";

import {
  readBridgeWealthAmountsHidden,
  subscribeBridgeWealthAmountsHidden,
  writeBridgeWealthAmountsHidden,
} from "@/lib/captain/bridge/bridge-wealth-privacy-shared";

/** Eye on the Übersicht wealth total. Server snapshot stays visible. */
export function useBridgeWealthAmountsHidden(): [
  boolean,
  (hidden: boolean) => void,
] {
  const hidden = useSyncExternalStore(
    subscribeBridgeWealthAmountsHidden,
    readBridgeWealthAmountsHidden,
    () => false,
  );
  const setHidden = useCallback((next: boolean) => {
    writeBridgeWealthAmountsHidden(next);
  }, []);
  return [hidden, setHidden];
}

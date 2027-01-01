"use client";

import { useSyncExternalStore } from "react";

import {
  readBridgeCashCardHidden,
  subscribeBridgeCashCardHidden,
  writeBridgeCashCardHidden,
} from "@/lib/captain/bridge/bridge-cash-card-hidden-shared";

/** Wallet card on the dashboard, hidden on this device or not. */
export function useBridgeCashCardHidden(): [
  boolean,
  (hidden: boolean) => void,
] {
  const hidden = useSyncExternalStore(
    subscribeBridgeCashCardHidden,
    readBridgeCashCardHidden,
    () => false,
  );
  return [hidden, writeBridgeCashCardHidden];
}

"use client";

import { useSyncExternalStore } from "react";

import {
  getBankAisActualsSyncBusy,
  getBankAisActualsSyncBusyServer,
  getBankAisHolenLines,
  getBankAisHolenLinesServer,
  subscribeBankAisActualsSync,
} from "@/lib/captain/bank-ais/bank-ais-actuals-sync-store-shared";

/** Holen spinner and per-account lines. Survives sheet close and route changes. */
export function useBankAisHolenSession() {
  const busy = useSyncExternalStore(
    subscribeBankAisActualsSync,
    getBankAisActualsSyncBusy,
    getBankAisActualsSyncBusyServer,
  );
  const lines = useSyncExternalStore(
    subscribeBankAisActualsSync,
    getBankAisHolenLines,
    getBankAisHolenLinesServer,
  );
  return { busy, lines };
}

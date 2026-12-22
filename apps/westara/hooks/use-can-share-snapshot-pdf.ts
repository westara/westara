"use client";

import { useSyncExternalStore } from "react";

import { canShareHouseholdSnapshotPdf } from "@/lib/captain/bridge/household-snapshot-export";

/**
 * Web Share file capability for household snapshot PDFs.
 * SSR / first paint: false (avoids Download → Share label flash).
 * Client snapshot is cached — capability is effectively stable per session.
 */
let clientCanShare: boolean | null = null;

function getClientSnapshot(): boolean {
  if (clientCanShare == null) {
    clientCanShare = canShareHouseholdSnapshotPdf();
  }
  return clientCanShare;
}

function getServerSnapshot(): boolean {
  return false;
}

/** No-op subscribe — capability does not change mid-session. */
function subscribe(): () => void {
  return () => {};
}

export function useCanShareSnapshotPdf(): boolean {
  return useSyncExternalStore(subscribe, getClientSnapshot, getServerSnapshot);
}

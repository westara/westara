"use client";

import { useSyncExternalStore } from "react";

import {
  getCaptainDisplayNameChromeServerSnapshot,
  getCaptainDisplayNameChromeSnapshot,
  parseCaptainDisplayNameChromeSnapshot,
  resolveCaptainChromeDisplayName,
  subscribeCaptainDisplayNameChrome,
} from "@/lib/captain/profile/display-name-chrome-shared";

/**
 * Live account-menu name: Profile save overlay, else layout identity.
 */
export function useCaptainChromeDisplayName(
  userId: string | null | undefined,
  layoutName: string | null | undefined,
): string | null {
  const snapshot = useSyncExternalStore(
    subscribeCaptainDisplayNameChrome,
    getCaptainDisplayNameChromeSnapshot,
    getCaptainDisplayNameChromeServerSnapshot,
  );
  const overlay = parseCaptainDisplayNameChromeSnapshot(snapshot);
  return resolveCaptainChromeDisplayName({
    userId,
    overlayUserId: overlay?.userId ?? null,
    overlayName: overlay?.displayName ?? null,
    layoutName,
  });
}

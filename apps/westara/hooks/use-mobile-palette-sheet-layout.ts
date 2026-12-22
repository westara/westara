"use client";

import { useSyncExternalStore } from "react";
import { measureMobilePaletteSheetLayout } from "@/lib/captain/core/command-palette-shared";
import { createKeyedObjectSnapshotCache } from "@/lib/react/sync-external-store-shared";

type MobilePaletteLayout = {
  maxHeightPx: number;
  bottomPx: number;
};

const EMPTY_MOBILE_PALETTE_LAYOUT: MobilePaletteLayout = {
  maxHeightPx: 0,
  bottomPx: 0,
};

const mobilePaletteLayoutCache =
  createKeyedObjectSnapshotCache<MobilePaletteLayout>(
    () => {
      if (typeof window === "undefined") return EMPTY_MOBILE_PALETTE_LAYOUT;
      const vv = window.visualViewport;
      return measureMobilePaletteSheetLayout({
        innerHeight: window.innerHeight,
        visualViewport: vv
          ? { height: vv.height, offsetTop: vv.offsetTop }
          : null,
      });
    },
    (v) => `${v.maxHeightPx}:${v.bottomPx}`,
    EMPTY_MOBILE_PALETTE_LAYOUT,
  );

function subscribeMobilePaletteLayout(onStoreChange: () => void) {
  if (typeof window === "undefined") return () => {};
  const vv = window.visualViewport;
  vv?.addEventListener("resize", onStoreChange);
  vv?.addEventListener("scroll", onStoreChange);
  window.addEventListener("resize", onStoreChange);
  return () => {
    vv?.removeEventListener("resize", onStoreChange);
    vv?.removeEventListener("scroll", onStoreChange);
    window.removeEventListener("resize", onStoreChange);
  };
}

/**
 * Soft-keyboard aware layout for the mobile bottom-sheet palette.
 * Sets max height to the visual viewport and lifts `bottom` so the sheet
 * is not trapped under the keyboard (iOS Safari / Android Chrome).
 */
export function useMobilePaletteSheetLayout(enabled: boolean): {
  maxHeightPx: number | null;
  bottomPx: number | null;
} {
  const layout = useSyncExternalStore(
    subscribeMobilePaletteLayout,
    mobilePaletteLayoutCache.getClientSnapshot,
    mobilePaletteLayoutCache.getServerSnapshot,
  );

  if (!enabled) {
    return { maxHeightPx: null, bottomPx: null };
  }
  return {
    maxHeightPx: layout.maxHeightPx > 0 ? layout.maxHeightPx : null,
    bottomPx: layout.maxHeightPx > 0 ? layout.bottomPx : null,
  };
}

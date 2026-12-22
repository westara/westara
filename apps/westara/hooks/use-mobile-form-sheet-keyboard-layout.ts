"use client";

import { useSyncExternalStore } from "react";

import {
  type MobileFormSheetKeyboardLayout,
  measureMobileFormSheetKeyboardLayout,
} from "@/lib/captain/core/sheet-keyboard-layout-shared";
import { createKeyedObjectSnapshotCache } from "@/lib/react/sync-external-store-shared";

const EMPTY_FORM_SHEET_KEYBOARD_LAYOUT: MobileFormSheetKeyboardLayout = {
  bottomPx: 0,
  maxHeightPx: null,
};

const formSheetKeyboardLayoutCache =
  createKeyedObjectSnapshotCache<MobileFormSheetKeyboardLayout>(
    () => {
      if (typeof window === "undefined") {
        return EMPTY_FORM_SHEET_KEYBOARD_LAYOUT;
      }
      const vv = window.visualViewport;
      return measureMobileFormSheetKeyboardLayout({
        innerHeight: window.innerHeight,
        visualViewport: vv
          ? { height: vv.height, offsetTop: vv.offsetTop }
          : null,
      });
    },
    (v) => `${v.bottomPx}:${v.maxHeightPx ?? "css"}`,
    EMPTY_FORM_SHEET_KEYBOARD_LAYOUT,
  );

function subscribeFormSheetKeyboardLayout(onStoreChange: () => void) {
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
 * Soft-keyboard inset for mobile bottom sheets.
 * Keyboard closed: CSS owns height (92dvh / max-content). Keyboard open:
 * lift `bottom` and cap `maxHeight` so the sheet stays on screen.
 */
export function useMobileFormSheetKeyboardLayout(enabled: boolean): {
  maxHeightPx: number | null;
  bottomPx: number;
} {
  const layout = useSyncExternalStore(
    subscribeFormSheetKeyboardLayout,
    formSheetKeyboardLayoutCache.getClientSnapshot,
    formSheetKeyboardLayoutCache.getServerSnapshot,
  );

  if (!enabled) {
    return { maxHeightPx: null, bottomPx: 0 };
  }
  return {
    maxHeightPx: layout.maxHeightPx,
    bottomPx: layout.bottomPx,
  };
}

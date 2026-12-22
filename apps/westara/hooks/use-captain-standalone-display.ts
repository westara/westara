"use client";

import { useSyncExternalStore } from "react";

import { isCaptainInstalledPwaDisplay } from "@/hooks/use-captain-app-viewport";

const DISPLAY_MODE_QUERIES = ["(display-mode: standalone)"] as const;

function subscribeStandalone(onStoreChange: () => void): () => void {
  const lists: MediaQueryList[] = [];
  try {
    for (const query of DISPLAY_MODE_QUERIES) {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onStoreChange);
      lists.push(mql);
    }
  } catch {
    /* matchMedia can throw in odd test / embedded hosts */
  }
  return () => {
    for (const mql of lists) {
      mql.removeEventListener("change", onStoreChange);
    }
  };
}

function getStandaloneServerSnapshot(): boolean {
  return false;
}

/** Home-screen / installed PWA — false during SSR. */
export function useCaptainStandaloneDisplay(): boolean {
  return useSyncExternalStore(
    subscribeStandalone,
    isCaptainInstalledPwaDisplay,
    getStandaloneServerSnapshot,
  );
}

"use client";

import { useCallback, useSyncExternalStore } from "react";

import {
  readCaptainStripExpandedOrNull,
  subscribeCaptainStripExpanded,
  writeCaptainStripExpanded,
} from "@/lib/captain/core/captain-strip-expanded-shared";

export function useCaptainStripExpanded(
  storageKey: string,
  defaultExpanded = false,
) {
  const expanded = useSyncExternalStore(
    subscribeCaptainStripExpanded,
    () => readCaptainStripExpandedOrNull(storageKey) ?? defaultExpanded,
    () => defaultExpanded,
  );

  const setExpanded = useCallback(
    (next: boolean) => {
      writeCaptainStripExpanded(storageKey, next);
    },
    [storageKey],
  );

  const toggleExpanded = useCallback(() => {
    setExpanded(!expanded);
  }, [expanded, setExpanded]);

  return { expanded, toggleExpanded, setExpanded };
}

/** Filter panels: remember user preference, else open when filters are active. */
export function useCaptainFiltersExpanded(
  storageKey: string,
  hasPanelFiltersOnLoad: boolean,
) {
  const expanded = useSyncExternalStore(
    subscribeCaptainStripExpanded,
    () => readCaptainStripExpandedOrNull(storageKey) ?? hasPanelFiltersOnLoad,
    () => hasPanelFiltersOnLoad,
  );

  const setExpanded = useCallback(
    (next: boolean) => {
      writeCaptainStripExpanded(storageKey, next);
    },
    [storageKey],
  );

  const toggleExpanded = useCallback(() => {
    setExpanded(!expanded);
  }, [expanded, setExpanded]);

  return { expanded, toggleExpanded, setExpanded };
}

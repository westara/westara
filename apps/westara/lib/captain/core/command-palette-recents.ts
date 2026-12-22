/**
 * In-session + localStorage recents store for the command palette.
 * Pure parse/rank lives in command-palette-shared.ts.
 */

import {
  COMMAND_PALETTE_RECENTS_KEY,
  parsePaletteRecents,
} from "@/lib/captain/core/command-palette-shared";
import { createKeyedObjectSnapshotCache } from "@/lib/react/sync-external-store-shared";

const EMPTY_PALETTE_RECENTS: string[] = [];

/** In-session write wins over localStorage (private mode / same-tab updates). */
let sessionPaletteRecents: string[] | null = null;

export const paletteRecentsCache = createKeyedObjectSnapshotCache<string[]>(
  () => {
    if (sessionPaletteRecents) return sessionPaletteRecents;
    try {
      if (typeof window === "undefined") return EMPTY_PALETTE_RECENTS;
      return parsePaletteRecents(
        window.localStorage.getItem(COMMAND_PALETTE_RECENTS_KEY),
      );
    } catch {
      return EMPTY_PALETTE_RECENTS;
    }
  },
  (ids) => ids.join("\0"),
  EMPTY_PALETTE_RECENTS,
);

const paletteRecentsListeners = new Set<() => void>();

export function subscribePaletteRecents(onStoreChange: () => void) {
  paletteRecentsListeners.add(onStoreChange);
  const onStorage = (event: StorageEvent) => {
    if (event.key === COMMAND_PALETTE_RECENTS_KEY || event.key === null) {
      // Cross-tab write — re-read storage, drop this-tab session override.
      sessionPaletteRecents = null;
      onStoreChange();
    }
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", onStorage);
  }
  return () => {
    paletteRecentsListeners.delete(onStoreChange);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", onStorage);
    }
  };
}

export function writePaletteRecents(ids: string[]) {
  const next = paletteRecentsCache.remember(ids);
  sessionPaletteRecents = next;
  try {
    window.localStorage.setItem(
      COMMAND_PALETTE_RECENTS_KEY,
      JSON.stringify(next),
    );
  } catch {
    // private mode / quota — session override still drives the store
  }
  for (const listener of paletteRecentsListeners) {
    listener();
  }
}

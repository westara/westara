"use client";

import { useSyncExternalStore } from "react";

/**
 * True when the primary pointer can hover (mouse / trackpad).
 * False on phones/tablets where tooltips cannot be opened before a tap.
 *
 * Prefer popovers or always-visible copy for critical help on touch.
 */
const HOVER_QUERY = "(hover: hover) and (pointer: fine)";

function subscribe(onStoreChange: () => void) {
  const mql = window.matchMedia(HOVER_QUERY);
  mql.addEventListener("change", onStoreChange);
  return () => mql.removeEventListener("change", onStoreChange);
}

function getSnapshot() {
  return window.matchMedia(HOVER_QUERY).matches;
}

/** SSR: assume fine pointer so desktop markup is stable; client corrects if touch. */
function getServerSnapshot() {
  return true;
}

export function useCanHover() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

import { useSyncExternalStore } from "react";

/**
 * True when viewport is at least `minWidth` px (inclusive).
 * SSR snapshot is false so chart-heavy trees stay unmounted until the client
 * knows the layout (avoids Recharts 0×0 warnings under `display: none`).
 */
export function useMinWidth(minWidth: number): boolean {
  return useSyncExternalStore(
    (onStoreChange) => {
      const mql = window.matchMedia(`(min-width: ${minWidth}px)`);
      mql.addEventListener("change", onStoreChange);
      return () => mql.removeEventListener("change", onStoreChange);
    },
    () => window.matchMedia(`(min-width: ${minWidth}px)`).matches,
    () => false,
  );
}

/**
 * True when viewport is at most `maxWidth` px (inclusive).
 * SSR snapshot is false (assume wide) to avoid desktop CLS on hydrate.
 */
export function useMaxWidth(maxWidth: number): boolean {
  return useSyncExternalStore(
    (onStoreChange) => {
      const mql = window.matchMedia(`(max-width: ${maxWidth}px)`);
      mql.addEventListener("change", onStoreChange);
      return () => mql.removeEventListener("change", onStoreChange);
    },
    () => window.matchMedia(`(max-width: ${maxWidth}px)`).matches,
    () => false,
  );
}

/**
 * Helpers for `useSyncExternalStore` when the snapshot is an **object**.
 *
 * React requires getSnapshot / getServerSnapshot to return a **cached** value
 * (same reference via Object.is) when the underlying store has not changed.
 * Returning `{ ... }` on every call causes:
 * - "The result of getServerSnapshot should be cached to avoid an infinite loop"
 * - "Maximum update depth exceeded"
 *
 * Primitives (boolean, number, string) are fine without this helper.
 */

export type KeyedObjectSnapshotCache<T> = {
  /** Client getSnapshot — stable when `keyOf(read())` is unchanged. */
  getClientSnapshot: () => T;
  /** Server getServerSnapshot — always the shared `empty` singleton. */
  getServerSnapshot: () => T;
  /** Update cache after a write so the next read is consistent. */
  remember: (value: T) => T;
  /** Test / reset only. */
  resetForTests: () => void;
};

/**
 * Build a small cache for object snapshots (localStorage, session flags, etc.).
 *
 * @param read Fresh read of the store (may allocate)
 * @param keyOf Stable string key of the semantic value
 * @param empty Shared empty singleton used for SSR and empty client state
 */
export function createKeyedObjectSnapshotCache<T>(
  read: () => T,
  keyOf: (value: T) => string,
  empty: T,
): KeyedObjectSnapshotCache<T> {
  let cachedKey = keyOf(empty);
  let cached: T = empty;

  function remember(value: T): T {
    const key = keyOf(value);
    if (key === cachedKey) return cached;
    cachedKey = key;
    // Prefer the empty singleton when the value is "empty" by key.
    cached = key === keyOf(empty) ? empty : value;
    return cached;
  }

  return {
    getClientSnapshot: () => remember(read()),
    getServerSnapshot: () => empty,
    remember,
    resetForTests: () => {
      cachedKey = keyOf(empty);
      cached = empty;
    },
  };
}

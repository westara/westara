/**
 * Session snapshot of live/due connections for palette / bar visibility.
 * Holen due is never decided from this cache — click always refetches.
 * getSnapshot is the stored snapshot only — person filter is applied in React.
 */

import type { RefreshBookDueSnapshot } from "@/lib/captain/refresh/refresh-captain-book-shared";

const listeners = new Set<() => void>();

let snapshot: RefreshBookDueSnapshot | null = null;

function emit(): void {
  for (const listener of listeners) listener();
}

export function subscribeRefreshBookDue(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getRefreshBookDueSnapshot(): RefreshBookDueSnapshot | null {
  return snapshot;
}

export function getRefreshBookDueSnapshotServer(): RefreshBookDueSnapshot | null {
  return null;
}

export function setRefreshBookDueSnapshot(
  next: RefreshBookDueSnapshot | null,
): void {
  snapshot = next;
  emit();
}

/** Tests only. */
export function resetRefreshBookDueStoreForTests(): void {
  snapshot = null;
  listeners.clear();
}

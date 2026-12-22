/**
 * Captain-marked lookalikes that are two real payments.
 * Stored in localStorage so Duplikate prüfen does not keep re-pairing them.
 */

import { createKeyedObjectSnapshotCache } from "@/lib/react/sync-external-store-shared";

export const BUDGET_RECONCILE_KEEP_BOTH_STORAGE_KEY =
  "captain.budget-reconcile.keep-both";

export const BUDGET_RECONCILE_KEEP_BOTH_CHANGE_EVENT =
  "captain-budget-reconcile-keep-both-change";

/** Stable empty snapshot for SSR / first paint. */
export const BUDGET_RECONCILE_KEEP_BOTH_EMPTY_KEYS: ReadonlySet<string> =
  new Set();

const KEEP_BOTH_MAX = 500;

export function budgetReconcileKeepBothKey(
  leftId: string,
  rightId: string,
): string {
  const a = leftId.trim();
  const b = rightId.trim();
  if (!a || !b || a === b) return "";
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

export function readBudgetReconcileKeepBothKeys(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(
      BUDGET_RECONCILE_KEEP_BOTH_STORAGE_KEY,
    );
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(
      parsed.filter(
        (item): item is string =>
          typeof item === "string" && item.includes(":"),
      ),
    );
  } catch {
    return new Set();
  }
}

function keepBothKeysSnapshotKey(keys: ReadonlySet<string>): string {
  if (keys.size === 0) return "";
  return [...keys].sort().join("\0");
}

const keepBothKeysSnapshotCache = createKeyedObjectSnapshotCache(
  readBudgetReconcileKeepBothKeys,
  keepBothKeysSnapshotKey,
  BUDGET_RECONCILE_KEEP_BOTH_EMPTY_KEYS,
);

function emitKeepBothKeysChange(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(BUDGET_RECONCILE_KEEP_BOTH_CHANGE_EVENT));
}

export function subscribeBudgetReconcileKeepBothKeys(
  onStoreChange: () => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onStoreChange();
  window.addEventListener(BUDGET_RECONCILE_KEEP_BOTH_CHANGE_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(
      BUDGET_RECONCILE_KEEP_BOTH_CHANGE_EVENT,
      handler,
    );
    window.removeEventListener("storage", handler);
  };
}

export function getBudgetReconcileKeepBothClientSnapshot(): ReadonlySet<string> {
  return keepBothKeysSnapshotCache.getClientSnapshot();
}

export function getBudgetReconcileKeepBothServerSnapshot(): ReadonlySet<string> {
  return keepBothKeysSnapshotCache.getServerSnapshot();
}

export function addBudgetReconcileKeepBothKey(key: string): Set<string> {
  const next = readBudgetReconcileKeepBothKeys();
  const trimmed = key.trim();
  if (!trimmed) return next;
  next.add(trimmed);
  if (typeof window === "undefined") {
    keepBothKeysSnapshotCache.remember(next);
    return next;
  }
  try {
    const list = [...next];
    const clipped =
      list.length > KEEP_BOTH_MAX
        ? list.slice(list.length - KEEP_BOTH_MAX)
        : list;
    window.localStorage.setItem(
      BUDGET_RECONCILE_KEEP_BOTH_STORAGE_KEY,
      JSON.stringify(clipped),
    );
  } catch {
    // Private browsing — ignore.
  }
  keepBothKeysSnapshotCache.remember(next);
  emitKeepBothKeysChange();
  return next;
}

/** Drop captain-marked lookalikes from Duplikate prüfen / Actuals whisper. */
export function filterBudgetReconcileKeepBothPairs<
  T extends { importedId: string; manualId: string },
>(pairs: readonly T[], keepBothKeys: ReadonlySet<string>): T[] {
  if (keepBothKeys.size === 0) return pairs as T[];
  return pairs.filter(
    (pair) =>
      !keepBothKeys.has(
        budgetReconcileKeepBothKey(pair.importedId, pair.manualId),
      ),
  );
}

/** Test / reset only. */
export function resetBudgetReconcileKeepBothSnapshotForTests(): void {
  keepBothKeysSnapshotCache.resetForTests();
}

/**
 * Shared client-side hover highlight across the Vermögen dashboard cards:
 * hovering Konten rows or Today drivers highlights the matching slice in
 * Allokation (and vice versa). Pure in-memory store — never persisted.
 */

import type { BridgeAccountSummaryId } from "@/lib/captain/bridge/bridge-account-card-shared";
import { isCashAllocationKey } from "@/lib/captain/bridge/bridge-allocation-legend-shared";
import { isBtcSymbol } from "@/lib/captain/bridge/treasury-shared";
import { isXbtForkSymbol } from "@/lib/captain/pricing/xbt-live-shared";

export type BridgeHighlightTarget =
  | "cash"
  | "btc"
  | "xbt"
  | "equity"
  | "other"
  | `eq:${string}`;

let activeTarget: BridgeHighlightTarget | null = null;
const listeners = new Set<() => void>();

export function readBridgeHighlightTarget(): BridgeHighlightTarget | null {
  return activeTarget;
}

export function subscribeBridgeHighlightTarget(
  onStoreChange: () => void,
): () => void {
  listeners.add(onStoreChange);
  return () => {
    listeners.delete(onStoreChange);
    if (listeners.size === 0) activeTarget = null;
  };
}

export function writeBridgeHighlightTarget(
  next: BridgeHighlightTarget | null,
): void {
  if (activeTarget === next) return;
  activeTarget = next;
  for (const listener of listeners) listener();
}

/** Map a Konten summary row onto a shared highlight target. */
export function highlightTargetForAccountRow(
  id: BridgeAccountSummaryId,
): BridgeHighlightTarget | null {
  if (
    id === "giro" ||
    id === "savings" ||
    id === "bausparen" ||
    id === "cashOnHand"
  ) {
    return "cash";
  }
  if (id === "bitcoin") return "btc";
  if (id === "depot") return "equity";
  if (id === "membership" || id === "other") return "other";
  return null;
}

/** Map a Today driver ticker onto a shared highlight target. */
export function highlightTargetForDriverSymbol(
  symbol: string,
): BridgeHighlightTarget | null {
  const clean = symbol.trim().toUpperCase();
  if (!clean) return null;
  if (isXbtForkSymbol(clean) || clean === "XBT") return "xbt";
  if (isBtcSymbol(clean)) return "btc";
  return `eq:${clean}`;
}

/** Map an Allokation slice key back onto a shared highlight target. */
export function highlightTargetForAllocationKey(
  key: string | null,
): BridgeHighlightTarget | null {
  if (!key) return null;
  if (isCashAllocationKey(key)) return "cash";
  if (key === "btc" || key === "bitcoin") return "btc";
  if (key === "xbt") return "xbt";
  if (key === "other") return "other";
  if (
    key === "equity" ||
    key === "us_equity" ||
    key === "eu_equity" ||
    key === "etf" ||
    key === "fund" ||
    key === "bond"
  ) {
    return "equity";
  }
  if (key.startsWith("eq:")) return key as `eq:${string}`;
  return null;
}

/** Find the Allocation slice key matching a cross-card hover target. */
export function resolveAllocationSliceKeyForHighlight(
  slices: readonly { key: string }[],
  target: BridgeHighlightTarget | null,
): string | null {
  if (!target) return null;
  const exact = slices.find((slice) => slice.key === target);
  if (exact) return exact.key;
  if (target === "cash") {
    return slices.find((slice) => isCashAllocationKey(slice.key))?.key ?? null;
  }
  if (target === "btc") {
    return (
      slices.find((slice) => slice.key === "btc" || slice.key === "bitcoin")
        ?.key ?? null
    );
  }
  if (target === "equity") {
    return (
      slices.find(
        (slice) =>
          slice.key === "equity" ||
          slice.key === "etf" ||
          slice.key === "us_equity" ||
          slice.key === "eu_equity",
      )?.key ?? null
    );
  }
  if (target.startsWith("eq:")) {
    const upper = target.toUpperCase();
    return (
      slices.find((slice) => slice.key.toUpperCase() === upper)?.key ??
      slices.find((slice) => slice.key === "equity")?.key ??
      null
    );
  }
  return null;
}

/** True when a Konten row corresponds to the active cross-card hover target. */
export function accountRowMatchesHighlight(
  id: BridgeAccountSummaryId,
  target: BridgeHighlightTarget | null,
): boolean {
  if (!target) return false;
  const rowTarget = highlightTargetForAccountRow(id);
  if (!rowTarget) return false;
  if (rowTarget === target) return true;
  if (rowTarget === "equity" && target.startsWith("eq:")) return true;
  return false;
}

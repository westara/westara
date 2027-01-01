/**
 * Shared client-side hover highlight across the Haushalt dashboard cards:
 * hovering a tacho arc or legend item in BridgeHouseholdHero lights that
 * category in its Westara category color and highlights matching rows in
 * BridgeCategoryPlanCard (and vice versa). Pure in-memory store.
 */

import { BRIDGE_PLAN_GAUGE_TAIL_KEY } from "@/lib/captain/bridge/bridge-plan-gauge-shared";
import { categoryTileTintCss } from "@/lib/captain/budget/budget-category-tiles-shared";

let activeCategoryKey: string | null = null;
const listeners = new Set<() => void>();

export function readBridgeHouseholdCategoryHighlight(): string | null {
  return activeCategoryKey;
}

export function subscribeBridgeHouseholdCategoryHighlight(
  onStoreChange: () => void,
): () => void {
  listeners.add(onStoreChange);
  return () => {
    listeners.delete(onStoreChange);
    if (listeners.size === 0) activeCategoryKey = null;
  };
}

export function writeBridgeHouseholdCategoryHighlight(
  next: string | null,
): void {
  const normalized = next?.trim() ? next.trim() : null;
  if (activeCategoryKey === normalized) return;
  activeCategoryKey = normalized;
  for (const listener of listeners) listener();
}

/** Category hover tint for a tacho arc or Kategorien dot. */
export function resolveHouseholdTachoCategoryTint(key: string): string {
  if (key === "__spend") return "var(--captain-gold)";
  if (key === BRIDGE_PLAN_GAUGE_TAIL_KEY) return "var(--captain-tile-move)";
  return categoryTileTintCss(key, "expense");
}

/** Compute Euro amount and share of spend for one tacho segment on hover. */
export function summarizeHouseholdTachoSegment(input: {
  partLength: number;
  totalLength: number;
  spend: number;
  exactAmount?: number | null;
}): { amount: number; sharePct: number } {
  const spend = Number.isFinite(input.spend) ? Math.abs(input.spend) : 0;
  if (
    input.exactAmount != null &&
    Number.isFinite(input.exactAmount) &&
    input.exactAmount >= 0
  ) {
    const exact = Math.abs(input.exactAmount);
    return {
      amount: exact,
      sharePct: spend > 0 ? Math.min((exact / spend) * 100, 100) : 0,
    };
  }
  const total =
    Number.isFinite(input.totalLength) && input.totalLength > 0
      ? input.totalLength
      : 0;
  const part =
    Number.isFinite(input.partLength) && input.partLength > 0
      ? input.partLength
      : 0;
  if (total <= 0 || part <= 0) {
    return { amount: 0, sharePct: 0 };
  }
  const share = Math.min(part / total, 1);
  return {
    amount: spend * share,
    sharePct: share * 100,
  };
}

/** True when a Kategorien row matches the active Household hover target. */
export function householdCategoryMatchesHighlight(
  category: string,
  active: string | null,
): boolean {
  if (
    !active ||
    active === BRIDGE_PLAN_GAUGE_TAIL_KEY ||
    active === "__spend"
  ) {
    return false;
  }
  return category.trim().toLowerCase() === active.trim().toLowerCase();
}

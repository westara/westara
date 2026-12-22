/** First-run Regeln carousel. Dismiss sticks in this browser. */

export const BUDGET_RULES_INTRO_DISMISSED_KEY =
  "captain.budget.rules.intro-dismissed";

export const BUDGET_RULES_INTRO_SLIDES = [
  "categories",
  "transfers",
  "booking",
] as const;

export type BudgetRulesIntroSlideId =
  (typeof BUDGET_RULES_INTRO_SLIDES)[number];

export function subscribeBudgetRulesIntroDismissed(
  onStoreChange: () => void,
): () => void {
  window.addEventListener("storage", onStoreChange);
  return () => window.removeEventListener("storage", onStoreChange);
}

export function readBudgetRulesIntroDismissed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return (
      window.localStorage.getItem(BUDGET_RULES_INTRO_DISMISSED_KEY) === "1"
    );
  } catch {
    return false;
  }
}

/** Hide the intro until the captain clears site data. */
export function writeBudgetRulesIntroDismissed(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(BUDGET_RULES_INTRO_DISMISSED_KEY, "1");
  } catch {
    // Private mode or quota — still notify so this view can close.
  }
  window.dispatchEvent(
    typeof StorageEvent === "function"
      ? new StorageEvent("storage", { key: BUDGET_RULES_INTRO_DISMISSED_KEY })
      : new Event("storage"),
  );
}

/** Snap index from a horizontal scroller. Width 0 stays on the first slide. */
export function budgetRulesIntroSlideIndex(
  scrollLeft: number,
  slideWidth: number,
  count: number,
): number {
  if (count <= 1 || slideWidth <= 0 || !Number.isFinite(scrollLeft)) return 0;
  const index = Math.round(scrollLeft / slideWidth);
  return Math.min(count - 1, Math.max(0, index));
}

/** Next slide, wrapping to the first after the last. */
export function budgetRulesIntroNextIndex(
  index: number,
  count: number,
): number {
  if (count <= 1) return 0;
  return (index + 1) % count;
}

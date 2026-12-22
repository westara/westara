export const BUDGET_SHOW_SUBTOTALS_KEY = "captain-budget-show-subtotals";
/** Default: show section totals (matches prior design default). */
export const BUDGET_SHOW_SUBTOTALS_DEFAULT = true;
export const BUDGET_SHOW_SUBTOTALS_EVENT =
  "captain-budget-show-subtotals-change";

export function subscribeBudgetShowSubtotals(onStoreChange: () => void) {
  const handler = () => onStoreChange();
  window.addEventListener("storage", handler);
  window.addEventListener(BUDGET_SHOW_SUBTOTALS_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(BUDGET_SHOW_SUBTOTALS_EVENT, handler);
  };
}

export function readBudgetShowSubtotals(): boolean {
  try {
    const saved = localStorage.getItem(BUDGET_SHOW_SUBTOTALS_KEY);
    if (saved === null) return BUDGET_SHOW_SUBTOTALS_DEFAULT;
    return saved === "true";
  } catch {
    return BUDGET_SHOW_SUBTOTALS_DEFAULT;
  }
}

export function writeBudgetShowSubtotals(next: boolean) {
  try {
    localStorage.setItem(BUDGET_SHOW_SUBTOTALS_KEY, String(next));
  } catch {
    // ignore quota / private mode
  }
  window.dispatchEvent(new Event(BUDGET_SHOW_SUBTOTALS_EVENT));
}

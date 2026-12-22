/** Client-safe dismiss state for the Actuals welcome hero. */

export const BUDGET_SPEND_WELCOME_DISMISSED_STORAGE_KEY =
  "captain_budget_spend_welcome_dismissed";

export const BUDGET_SPEND_WELCOME_CHANGE_EVENT =
  "captain-budget-spend-welcome-change";

export function subscribeBudgetSpendWelcomeDismissed(
  onStoreChange: () => void,
): () => void {
  const handler = () => onStoreChange();
  window.addEventListener(BUDGET_SPEND_WELCOME_CHANGE_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(BUDGET_SPEND_WELCOME_CHANGE_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}

export function readBudgetSpendWelcomeDismissed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return (
      window.localStorage.getItem(
        BUDGET_SPEND_WELCOME_DISMISSED_STORAGE_KEY,
      ) === "1"
    );
  } catch {
    return false;
  }
}

export function writeBudgetSpendWelcomeDismissed(dismissed: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (dismissed) {
      window.localStorage.setItem(
        BUDGET_SPEND_WELCOME_DISMISSED_STORAGE_KEY,
        "1",
      );
    } else {
      window.localStorage.removeItem(
        BUDGET_SPEND_WELCOME_DISMISSED_STORAGE_KEY,
      );
    }
    window.dispatchEvent(new Event(BUDGET_SPEND_WELCOME_CHANGE_EVENT));
  } catch {
    // Private browsing or quota — ignore.
  }
}

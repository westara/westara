/** Whether the Actuals year chart is open. Client storage only. */

/** The year chart stays closed until the captain opens it. */
export const BUDGET_ACTUALS_TREND_OPEN_DEFAULT = false;

export const BUDGET_ACTUALS_TREND_OPEN_STORAGE_KEY =
  "captain.budget.actuals.trend-open.v1";

const BUDGET_ACTUALS_TREND_OPEN_EVENT =
  "captain-budget-actuals-trend-open-change";

export function parseBudgetActualsCardOpen(
  value: string | null | undefined,
): boolean | null {
  if (value === "on") return true;
  if (value === "off") return false;
  return null;
}

export function readBudgetActualsTrendOpen(): boolean {
  return readCardOpen(
    BUDGET_ACTUALS_TREND_OPEN_STORAGE_KEY,
    BUDGET_ACTUALS_TREND_OPEN_DEFAULT,
  );
}

export function subscribeBudgetActualsTrendOpen(
  onStoreChange: () => void,
): () => void {
  return subscribeCardOpen(BUDGET_ACTUALS_TREND_OPEN_EVENT, onStoreChange);
}

export function writeBudgetActualsTrendOpen(open: boolean): void {
  writeCardOpen(
    BUDGET_ACTUALS_TREND_OPEN_STORAGE_KEY,
    open,
    BUDGET_ACTUALS_TREND_OPEN_EVENT,
  );
}

function readCardOpen(key: string, fallback: boolean): boolean {
  if (typeof window === "undefined") return fallback;
  try {
    return (
      parseBudgetActualsCardOpen(window.localStorage.getItem(key)) ?? fallback
    );
  } catch {
    return fallback;
  }
}

function subscribeCardOpen(
  eventName: string,
  onStoreChange: () => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onStoreChange();
  window.addEventListener(eventName, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(eventName, handler);
    window.removeEventListener("storage", handler);
  };
}

function writeCardOpen(key: string, open: boolean, eventName: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, open ? "on" : "off");
    window.dispatchEvent(new Event(eventName));
  } catch {
    /* private mode / quota */
  }
}

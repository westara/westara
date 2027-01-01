/**
 * "Skip" on the balance check, remembered per captain on this device.
 * Answering needs no memory: the balance itself is then from today.
 */

import { BRIDGE_ACTIVATION_CHANGE_EVENT } from "@/lib/captain/bridge/bridge-activation-checklist-shared";
import {
  activationStorageKeyForUser,
  getActivationStorageUserId,
} from "@/lib/captain/bridge/bridge-activation-client-shared";
import { BRIDGE_BALANCE_CHECK_DAYS } from "@/lib/captain/bridge/bridge-missing-balance-shared";
import { daysBetweenDates } from "@/lib/captain/budget/budget-reconcile-shared";

export const BRIDGE_BALANCE_CHECK_LATER_KEY =
  "captain.bridge.balance-check-later.v1";
const CHANGE_EVENT = "captain-bridge-balance-check-change";

/** Until the captain is known nothing is asked: it could be put off already. */
export const BALANCE_CHECK_UNKNOWN = "unknown";

/** The day it was put off (YYYY-MM-DD), "" for never. */
export function readBalanceCheckLater(): string {
  if (typeof window === "undefined") return BALANCE_CHECK_UNKNOWN;
  const userId = getActivationStorageUserId();
  if (!userId) return BALANCE_CHECK_UNKNOWN;
  try {
    return (
      window.localStorage.getItem(
        activationStorageKeyForUser(BRIDGE_BALANCE_CHECK_LATER_KEY, userId),
      ) ?? ""
    );
  } catch {
    return "";
  }
}

export function writeBalanceCheckLater(todayYmd: string): void {
  if (typeof window === "undefined") return;
  const userId = getActivationStorageUserId();
  if (!userId) return;
  try {
    window.localStorage.setItem(
      activationStorageKeyForUser(BRIDGE_BALANCE_CHECK_LATER_KEY, userId),
      todayYmd,
    );
  } catch {
    return;
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function subscribeBalanceCheckLater(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const events = [CHANGE_EVENT, BRIDGE_ACTIVATION_CHANGE_EVENT, "storage"];
  for (const name of events) window.addEventListener(name, onChange);
  return () => {
    for (const name of events) window.removeEventListener(name, onChange);
  };
}

export function balanceCheckMayAsk(later: string, todayYmd: string): boolean {
  if (later === BALANCE_CHECK_UNKNOWN) return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(later)) return true;
  const days = daysBetweenDates(later, todayYmd);
  return days == null || Math.abs(days) >= BRIDGE_BALANCE_CHECK_DAYS;
}

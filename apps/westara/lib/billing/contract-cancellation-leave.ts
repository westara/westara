import { SETTINGS_BILLING_PATH } from "@captain/billing-shared";

/** Signed-out visitors have no Tarif page. Login is the public way back into the app. */
export const CANCELLATION_LEAVE_SIGNED_OUT_HREF = "/login";

/**
 * Where Abbrechen goes when there is no page to pop.
 * Signed-in: Tarif, the page that links here. Signed-out: login.
 */
export function cancellationLeaveHref(signedIn: boolean): string {
  return signedIn ? SETTINGS_BILLING_PATH : CANCELLATION_LEAVE_SIGNED_OUT_HREF;
}

/**
 * Pop browser history only when it returns to a real previous page.
 * `history.length` alone is not enough: some browsers report more than 1
 * on a cold open, and a same-tab visit from marketing is cross-origin.
 */
export function shouldPopCancellationHistory(input: {
  historyLength: number;
  referrer: string;
  origin: string;
  captainStackCanPop: boolean;
}): boolean {
  if (input.historyLength <= 1) return false;
  if (input.captainStackCanPop) return true;
  const referrer = input.referrer.trim();
  if (!referrer) return false;
  try {
    const ref = new URL(referrer);
    if (ref.origin === input.origin) {
      return !ref.pathname.startsWith("/kuendigen");
    }
    return true;
  } catch {
    return false;
  }
}

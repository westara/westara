/**
 * What this browser remembers about passkeys. A site cannot ask a device
 * whether it holds one, so we note it when one was used or added here, and
 * when the person said no. Only decides whether to show an offer.
 */

const USED_KEY = "westara.passkey.used-here";
const settledKey = (userId: string) => `westara.passkey.settled:${userId}`;

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    // Blocked storage: the offer may come up once more.
    return null;
  }
}

function write(key: string): void {
  try {
    storage()?.setItem(key, "1");
  } catch {
    // Full or blocked storage, see above.
  }
}

/** A passkey stored on this device just signed someone in. */
export function notePasskeyUsedHere(): void {
  write(USED_KEY);
}

/** This device has a passkey for the account, or the person wants none. */
export function settlePasskeyOnDevice(userId: string): void {
  write(settledKey(userId));
}

/** After a passkey sign-in: now we know whose passkey it was. */
export function claimPasskeyUsedHere(userId: string): void {
  const store = storage();
  if (!store?.getItem(USED_KEY)) return;
  store.removeItem(USED_KEY);
  settlePasskeyOnDevice(userId);
}

export function isPasskeySettledOnDevice(userId: string): boolean {
  return storage()?.getItem(settledKey(userId)) === "1";
}

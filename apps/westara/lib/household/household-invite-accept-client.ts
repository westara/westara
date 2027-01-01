/**
 * Remembers that the person pressed "accept" on this invite in this browser.
 *
 * Accepting needs a proven mailbox, so an emailed link sits between the press
 * and the join. When the link opens in the same browser the join finishes on
 * its own. The mark is only ever written by that press. It is never read from
 * the address, or a prepared link could move someone into a household.
 */
const STORAGE_KEY = "westara.invite-accept";
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

export function rememberInviteAccept(token: string): void {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ token, at: Date.now() }),
    );
  } catch {
    // Storage blocked: the person presses accept once more after signing in.
  }
}

/** True once, for the invite that was accepted here in the last 24 hours. */
export function takeInviteAccept(token: string): boolean {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return false;
    const mark = JSON.parse(raw) as { token?: unknown; at?: unknown };
    if (mark.token !== token) return false;
    window.localStorage.removeItem(STORAGE_KEY);
    return typeof mark.at === "number" && Date.now() - mark.at < MAX_AGE_MS;
  } catch {
    return false;
  }
}

/** Non-destructive check for a pending accept mark in this browser. */
export function hasPendingInviteAccept(token: string): boolean {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return false;
    const mark = JSON.parse(raw) as { token?: unknown; at?: unknown };
    return (
      mark.token === token &&
      typeof mark.at === "number" &&
      Date.now() - mark.at < MAX_AGE_MS
    );
  } catch {
    return false;
  }
}

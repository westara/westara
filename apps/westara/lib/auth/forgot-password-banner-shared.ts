/**
 * Forgot-password banner flag, scoped to the signed-in captain.
 * The unscoped legacy key is never read. Sign-out clears every key.
 */

export const FORGOT_PASSWORD_BANNER_STORAGE_KEY =
  "westara.forgot-password-banner";

export const FORGOT_PASSWORD_BANNER_CHANGE_EVENT =
  "westara-forgot-password-banner";

let bannerUserId: string | null = null;

/** Assign the storage scope without notifying. Safe during render. */
export function bindForgotPasswordBannerUserIdSilent(
  userId: string | null,
): void {
  bannerUserId = userId?.trim() || null;
}

export function forgotPasswordBannerStorageKey(userId: string): string {
  return `${FORGOT_PASSWORD_BANNER_STORAGE_KEY}.${userId.trim()}`;
}

function scopedStorageKey(): string | null {
  if (!bannerUserId) return null;
  return forgotPasswordBannerStorageKey(bannerUserId);
}

export function readForgotPasswordBannerVisible(): boolean {
  if (typeof window === "undefined") return false;
  const key = scopedStorageKey();
  if (!key) return false;
  return window.sessionStorage.getItem(key) === "show";
}

export function readForgotPasswordBannerVisibleServer(): boolean {
  return false;
}

export function subscribeForgotPasswordBanner(onStoreChange: () => void) {
  window.addEventListener(FORGOT_PASSWORD_BANNER_CHANGE_EVENT, onStoreChange);
  return () =>
    window.removeEventListener(
      FORGOT_PASSWORD_BANNER_CHANGE_EVENT,
      onStoreChange,
    );
}

export function writeForgotPasswordBanner(value: "show" | "dismiss"): void {
  if (typeof window === "undefined") return;
  const key = scopedStorageKey();
  if (!key) return;
  window.sessionStorage.setItem(key, value);
  window.dispatchEvent(new Event(FORGOT_PASSWORD_BANNER_CHANGE_EVENT));
}

/** Removes the legacy unscoped key and every per-user key in this tab. */
export function clearForgotPasswordBannerFlags(): void {
  bannerUserId = null;
  if (typeof window === "undefined") return;
  const storage = window.sessionStorage;
  const keys: string[] = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (!key) continue;
    if (
      key === FORGOT_PASSWORD_BANNER_STORAGE_KEY ||
      key.startsWith(`${FORGOT_PASSWORD_BANNER_STORAGE_KEY}.`)
    ) {
      keys.push(key);
    }
  }
  for (const key of keys) storage.removeItem(key);
}

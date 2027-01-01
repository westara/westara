/**
 * Remembers a successful password sign-in on this browser only.
 * Never sent to the server and never looks up an email address.
 */
const STORAGE_KEY = "westara.login-prefer-password";
const CHANGE_EVENT = "westara:login-prefer-password-change";

export function readPasswordLoginPreference(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function readPasswordLoginPreferenceServerSnapshot(): boolean {
  return false;
}

export function subscribePasswordLoginPreference(
  onStoreChange: () => void,
): () => void {
  if (typeof window === "undefined") return () => undefined;
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === STORAGE_KEY) onStoreChange();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(CHANGE_EVENT, onStoreChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(CHANGE_EVENT, onStoreChange);
  };
}

export function rememberPasswordLoginPreference(): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, "1");
    window.dispatchEvent(new Event(CHANGE_EVENT));
  } catch {
    // Storage unavailable (private mode / blocked): fall back to email-link view.
  }
}

export function clearPasswordLoginPreference(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
    window.dispatchEvent(new Event(CHANGE_EVENT));
  } catch {
    // Storage unavailable: nothing to clear.
  }
}

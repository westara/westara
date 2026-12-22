/**
 * Phone stack Back — pop in-app history, else Übersicht.
 * Session stack is reconstructed from location keys (not browser history.length,
 * which includes other origins and does not reset on PWA cold start the way we need).
 */

import { normalizeCaptainPathname } from "@/lib/captain/nav/captain-nav";

/** Übersicht — fallback when the phone stack has nothing to pop. */
export const CAPTAIN_MOBILE_HOME_HREF = "/bridge";

let stack: string[] = [];

export function resetCaptainMobileHistory(): void {
  stack = [];
}

export function captainMobileLocationKey(
  pathname: string,
  search?: string | null,
): string {
  const path = normalizeCaptainPathname(pathname);
  const raw = (search ?? "").replace(/^\?/, "");
  return raw.length > 0 ? `${path}?${raw}` : path;
}

export function rememberCaptainMobileLocation(key: string): void {
  const current = stack[stack.length - 1];
  if (current === key) return;
  if (stack.length >= 2 && stack[stack.length - 2] === key) {
    stack.pop();
    return;
  }
  stack.push(key);
}

export function canPopCaptainMobileHistory(): boolean {
  return stack.length > 1;
}

/** `back` = `router.back()`; `home` = push Übersicht. */
export function resolveCaptainMobileBackAction(): "back" | "home" {
  return canPopCaptainMobileHistory() ? "back" : "home";
}

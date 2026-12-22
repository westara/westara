"use client";

import { bridgeHomeCookieLine } from "@/lib/captain/bridge/bridge-home-shared";

/** Übersicht links that read the start-page cookies (tab, logo, loading). */
const listeners = new Set<() => void>();

/** Writes one start-page device cookie. Silent where cookies are blocked. */
export function writeBridgeHomeCookie(name: string, value: string): void {
  try {
    // biome-ignore lint/suspicious/noDocumentCookie: device preference the server reads on `/bridge`
    document.cookie = bridgeHomeCookieLine(name, value);
  } catch {
    /* SSR guard or blocked cookies */
    return;
  }
  for (const listener of listeners) listener();
}

/**
 * `useSyncExternalStore` subscription: a start-page cookie written here, or
 * the window coming back (another tab may have pinned a start page).
 */
export function subscribeBridgeHomeCookies(onChange: () => void): () => void {
  listeners.add(onChange);
  window.addEventListener("focus", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("focus", onChange);
  };
}

/** The browser's cookie line; a string, so React compares it by value. */
export function readBridgeHomeCookieSnapshot(): string {
  try {
    return document.cookie;
  } catch {
    return "";
  }
}

/** Server render: the device cookies are not readable there. */
export function readBridgeHomeCookieServerSnapshot(): null {
  return null;
}

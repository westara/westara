"use client";

import { CAPTAIN_SIDEBAR_COLLAPSED_COOKIE } from "@/lib/captain/theme/shell-html-props-shared";
import {
  CAPTAIN_SIDEBAR_COLLAPSED_STORAGE_KEY,
  readCaptainSidebarCollapsedPreference,
  resolveCaptainSidebarCollapsed,
} from "@/lib/captain/theme/sidebar-preference";

const SIDEBAR_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export const CAPTAIN_SIDEBAR_COLLAPSED_EVENT = "captain-sidebar-collapsed";

export function subscribeCaptainSidebarCollapsed(
  onStoreChange: () => void,
): () => void {
  const handler = () => onStoreChange();
  window.addEventListener("resize", handler);
  window.addEventListener("storage", handler);
  window.addEventListener(CAPTAIN_SIDEBAR_COLLAPSED_EVENT, handler);
  return () => {
    window.removeEventListener("resize", handler);
    window.removeEventListener("storage", handler);
    window.removeEventListener(CAPTAIN_SIDEBAR_COLLAPSED_EVENT, handler);
  };
}

export function notifyCaptainSidebarCollapsedChange(): void {
  window.dispatchEvent(new Event(CAPTAIN_SIDEBAR_COLLAPSED_EVENT));
}

export function persistCaptainSidebarCollapsedPreference(
  collapsed: boolean,
): void {
  const value = collapsed ? "1" : "0";
  try {
    localStorage.setItem(
      CAPTAIN_SIDEBAR_COLLAPSED_STORAGE_KEY,
      collapsed ? "1" : "0",
    );
  } catch {
    /* private mode */
  }
  try {
    // biome-ignore lint/suspicious/noDocumentCookie: sync preference for SSR html data attr
    document.cookie = `${CAPTAIN_SIDEBAR_COLLAPSED_COOKIE}=${value}; path=/; max-age=${SIDEBAR_COOKIE_MAX_AGE}; samesite=lax`;
    document.documentElement.dataset.captainSidebarCollapsed = value;
  } catch {
    /* SSR guard */
  }
  try {
    notifyCaptainSidebarCollapsedChange();
  } catch {
    /* SSR guard */
  }
}

export function readCaptainSidebarCollapsedFromDom(): boolean {
  if (typeof document === "undefined") return false;
  const value = document.documentElement.dataset.captainSidebarCollapsed;
  if (value === "1") return true;
  if (value === "0") return false;
  return false;
}

export function resolveCaptainSidebarCollapsedNow(): boolean {
  if (typeof window === "undefined") return false;
  if (document.documentElement.dataset.captainSidebarCollapsed != null) {
    return readCaptainSidebarCollapsedFromDom();
  }
  return resolveCaptainSidebarCollapsed({
    viewportWidth: window.innerWidth,
    storedPreference: readCaptainSidebarCollapsedPreference(),
  });
}

export function getCaptainSidebarCollapsedSnapshot(): boolean {
  return resolveCaptainSidebarCollapsedNow();
}

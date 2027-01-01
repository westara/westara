"use client";

/**
 * Answers so far, kept for this tab: a reload or a language change must not
 * lose them. Falls back to memory where session storage is blocked.
 */

const STORAGE_KEY = "westara.calm-onboarding";

let current: string | null = null;
const listeners = new Set<() => void>();

/** Raw text, so `useSyncExternalStore` compares it by value. */
export function readCalmDraft(): string {
  if (current !== null) return current;
  try {
    current = window.sessionStorage.getItem(STORAGE_KEY) ?? "";
  } catch {
    current = "";
  }
  return current;
}

export function writeCalmDraft(raw: string): void {
  current = raw;
  try {
    if (raw) window.sessionStorage.setItem(STORAGE_KEY, raw);
    else window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Blocked or full storage: the copy in memory carries this visit.
  }
  for (const listener of listeners) listener();
}

export function subscribeCalmDraft(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

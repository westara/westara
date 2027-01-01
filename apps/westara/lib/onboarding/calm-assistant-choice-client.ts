"use client";

/**
 * The AI assistant choice made on the first screens, on this device only. It opens
 * one card on the dashboard; dismissing the card or answering "no" clears it.
 */

import {
  type CalmAssistant,
  isCalmAssistant,
} from "@/lib/onboarding/calm-onboarding-shared";

const listeners = new Set<() => void>();

function storageKey(userId: string): string {
  return `westara.calm-assistant.${userId}`;
}

export function readCalmAssistantChoice(userId: string): CalmAssistant | null {
  try {
    const value = window.localStorage.getItem(storageKey(userId));
    return isCalmAssistant(value) ? value : null;
  } catch {
    return null;
  }
}

export function saveCalmAssistantChoice(
  userId: string,
  choice: CalmAssistant | null,
): void {
  try {
    if (choice) window.localStorage.setItem(storageKey(userId), choice);
    else window.localStorage.removeItem(storageKey(userId));
  } catch {
    // Without storage there is no card. The connector stays in Settings.
  }
  for (const listener of listeners) listener();
}

export function subscribeCalmAssistantChoice(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

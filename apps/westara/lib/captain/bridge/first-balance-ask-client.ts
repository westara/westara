"use client";

/**
 * „Wie viel ist heute auf deinem Girokonto?“ stands on the dashboard, the
 * Einrichten menu in the header. While the question is on the page, the menu
 * asks the same one and leads to its field.
 */

let focusField: (() => void) | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

/** The question is on the page. Returns the cleanup for when it leaves. */
export function registerFirstBalanceAsk(focus: () => void): () => void {
  focusField = focus;
  emit();
  return () => {
    if (focusField !== focus) return;
    focusField = null;
    emit();
  };
}

export function subscribeFirstBalanceAsk(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Puts the cursor in the field. Null while the page does not ask. */
export function getFirstBalanceAsk(): (() => void) | null {
  return focusField;
}

export function getServerFirstBalanceAsk(): null {
  return null;
}

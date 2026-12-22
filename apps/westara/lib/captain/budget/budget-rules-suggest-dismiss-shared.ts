/**
 * Nein on a suggestion. The card stays hidden for 90 days, per owner.
 * The server still returns the suggestion. This module only remembers the no.
 */

import { budgetRuleSuggestDedupeKey } from "@/lib/captain/budget/budget-rule-conflicts-shared";

const PREFIX = "westara.rules.suggestDismiss.v1:";
const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000;
const dismissListeners = new Set<() => void>();

export function subscribeSuggestDismiss(onStoreChange: () => void): () => void {
  dismissListeners.add(onStoreChange);
  return () => {
    dismissListeners.delete(onStoreChange);
  };
}

function notifySuggestDismiss(): void {
  for (const listener of dismissListeners) listener();
}

export type SuggestDismissStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

function storageKey(ownerId: string): string {
  return PREFIX + ownerId;
}

function readMap(
  storage: SuggestDismissStorage,
  ownerId: string,
): Record<string, string> {
  try {
    const raw = storage.getItem(storageKey(ownerId));
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === "string") out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

function expired(iso: string, nowMs: number): boolean {
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return true;
  return nowMs - then > NINETY_DAYS_MS;
}

/** Drop entries older than 90 days and return the map that remains. */
export function readSuggestDismissals(
  storage: SuggestDismissStorage,
  ownerId: string,
  now: Date,
): Record<string, string> {
  const nowMs = now.getTime();
  const current = readMap(storage, ownerId);
  const kept: Record<string, string> = {};
  for (const [key, iso] of Object.entries(current)) {
    if (!expired(iso, nowMs)) kept[key] = iso;
  }
  if (Object.keys(kept).length !== Object.keys(current).length) {
    storage.setItem(storageKey(ownerId), JSON.stringify(kept));
  }
  return kept;
}

export function dismissRuleSuggestion(
  storage: SuggestDismissStorage,
  ownerId: string,
  needle: string,
  flow: string,
  now: Date,
): void {
  const map = readSuggestDismissals(storage, ownerId, now);
  map[budgetRuleSuggestDedupeKey(needle, flow)] = now.toISOString();
  storage.setItem(storageKey(ownerId), JSON.stringify(map));
  notifySuggestDismiss();
}

/** True while the Nein is still inside 90 days. A missing key is shown. */
export function isRuleSuggestionDismissed(
  storage: SuggestDismissStorage,
  ownerId: string,
  needle: string,
  flow: string,
  now: Date,
): boolean {
  const map = readSuggestDismissals(storage, ownerId, now);
  const iso = map[budgetRuleSuggestDedupeKey(needle, flow)];
  return typeof iso === "string" && !expired(iso, now.getTime());
}

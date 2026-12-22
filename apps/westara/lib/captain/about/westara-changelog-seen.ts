"use client";

import { getChangelogLatestDate } from "@captain/marketing-shared/changelog-shared";
import { useSyncExternalStore } from "react";

const STORAGE_KEY = "westara.changelog.lastSeen";
const SEEN_EVENT = "westara-changelog-seen";
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function changelogHasUnread(): boolean {
  if (typeof window === "undefined") return false;
  const latest = getChangelogLatestDate();
  if (!latest) return false;
  let seen: string | null = null;
  try {
    seen = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return false;
  }
  if (!seen || !ISO_DATE.test(seen)) return true;
  return seen < latest;
}

export function markChangelogSeen(): void {
  if (typeof window === "undefined") return;
  const latest = getChangelogLatestDate();
  if (!latest) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, latest);
    window.dispatchEvent(new Event(SEEN_EVENT));
  } catch {
    // Private mode or blocked storage. The sheet still opens.
  }
}

function subscribe(onStoreChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) onStoreChange();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(SEEN_EVENT, onStoreChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(SEEN_EVENT, onStoreChange);
  };
}

export function useChangelogUnread(): boolean {
  return useSyncExternalStore(subscribe, changelogHasUnread, () => false);
}

/**
 * Per-captain record for the first net-worth card.
 * Steps themselves come from the books. This only remembers dismiss and the one showing of the total.
 */

import { BRIDGE_ACTIVATION_CHANGE_EVENT } from "@/lib/captain/bridge/bridge-activation-checklist-shared";
import {
  activationStorageKeyForUser,
  getActivationStorageUserId,
} from "@/lib/captain/bridge/bridge-activation-client-shared";
import type { FirstNetWorthRecord } from "@/lib/captain/bridge/first-net-worth-progress-shared";

export const FIRST_NET_WORTH_RECORD_KEY = "captain.bridge.first-net-worth.v1";

export const FIRST_NET_WORTH_CHANGE_EVENT =
  "captain-bridge-first-net-worth-change";

const SERVER_SNAPSHOT = "server:none";

function parseRecord(value: string | null): FirstNetWorthRecord {
  if (value === "active" || value === "dismissed" || value === "celebrated") {
    return value;
  }
  return "none";
}

export function readFirstNetWorthRecord(): FirstNetWorthRecord {
  if (typeof window === "undefined") return "none";
  const userId = getActivationStorageUserId();
  if (!userId) return "none";
  try {
    return parseRecord(
      window.localStorage.getItem(
        activationStorageKeyForUser(FIRST_NET_WORTH_RECORD_KEY, userId),
      ),
    );
  } catch {
    return "none";
  }
}

/** `scoped:active` once the captain id is bound. Strings stay Object.is-stable. */
export function readFirstNetWorthSnapshot(): string {
  if (typeof window === "undefined") return SERVER_SNAPSHOT;
  const userId = getActivationStorageUserId();
  if (!userId) return "unscoped:none";
  return `scoped:${readFirstNetWorthRecord()}`;
}

export function firstNetWorthSnapshotRecord(snapshot: string): {
  scoped: boolean;
  record: FirstNetWorthRecord;
} {
  const [scope, record] = snapshot.split(":");
  return {
    scoped: scope === "scoped",
    record: parseRecord(record ?? null),
  };
}

export function writeFirstNetWorthRecord(
  next: Exclude<FirstNetWorthRecord, "none">,
): void {
  if (typeof window === "undefined") return;
  const userId = getActivationStorageUserId();
  if (!userId) return;
  try {
    window.localStorage.setItem(
      activationStorageKeyForUser(FIRST_NET_WORTH_RECORD_KEY, userId),
      next,
    );
  } catch {
    return;
  }
  window.dispatchEvent(new Event(FIRST_NET_WORTH_CHANGE_EVENT));
  window.dispatchEvent(new Event(BRIDGE_ACTIVATION_CHANGE_EVENT));
}

export function subscribeFirstNetWorthRecord(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onChange();
  window.addEventListener(FIRST_NET_WORTH_CHANGE_EVENT, handler);
  window.addEventListener(BRIDGE_ACTIVATION_CHANGE_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(FIRST_NET_WORTH_CHANGE_EVENT, handler);
    window.removeEventListener(BRIDGE_ACTIVATION_CHANGE_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}

export function getFirstNetWorthServerSnapshot(): string {
  return SERVER_SNAPSHOT;
}

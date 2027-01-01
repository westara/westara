/**
 * Browser state for the Übersicht Einrichten card.
 * localStorage holds what was closed or put off until the server prefs load.
 * The server wins after that.
 */

import {
  ACTIVATION_STEP_IDS,
  type ActivationClientState,
  type ActivationStepId,
  BRIDGE_ACTIVATION_CHANGE_EVENT,
  BRIDGE_ACTIVATION_DISMISSED_KEY,
  BRIDGE_ACTIVATION_JOURNEY_KEY,
  BRIDGE_ACTIVATION_SKIPPED_KEY,
} from "@/lib/captain/bridge/bridge-activation-checklist-shared";
import { createKeyedObjectSnapshotCache } from "@/lib/react/sync-external-store-shared";

/**
 * Active captain for scoped setup localStorage.
 * Until set, dismiss/skip read as empty (safe first paint for new accounts).
 */
let activationStorageUserId: string | null = null;

/**
 * Assign activation storage scope without notifying subscribers.
 * Safe during React render (parent before children) so the first client
 * snapshot sees the correct per-user localStorage keys without dispatching
 * during render (which can warn under concurrent remounts).
 */
export function bindActivationStorageUserIdSilent(userId: string | null): void {
  assignActivationStorageUserId(userId);
}

/**
 * Bind activation localStorage to the signed-in captain and notify.
 * Prefer this from effects / intentional switches — not during render.
 */
export function setActivationStorageUserId(userId: string | null): void {
  if (!assignActivationStorageUserId(userId)) return;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(BRIDGE_ACTIVATION_CHANGE_EVENT));
  }
}

/** Test helper — current storage user scope. */
export function getActivationStorageUserId(): string | null {
  return activationStorageUserId;
}

/** Resolve the full localStorage key for a base (requires active user). */
export function activationStorageKeyForUser(
  baseKey: string,
  userId: string,
): string {
  return `${baseKey}.${userId.trim()}`;
}

function scopedStorageKey(baseKey: string): string | null {
  if (!activationStorageUserId) return null;
  return activationStorageKeyForUser(baseKey, activationStorageUserId);
}

type ActivationServerFlags = {
  loaded: boolean;
  dismissed: boolean;
  completionSeen: boolean;
};

let activationServerFlags: ActivationServerFlags = {
  loaded: false,
  dismissed: false,
  completionSeen: false,
};
/** Menu, ⌘K, or the header ring asked to show the card again. */
let activationForceOpen = false;
/** Ignore a stale setup-progress GET while dismiss or resume is in flight. */
let activationPrefsDirty = false;
/** „Später“ writes on their way to the server. */
let skipWritesInFlight = 0;
/** Moves on when a skip write lands; older setup-progress answers are stale. */
let skipGeneration = 0;
/** The server holds a „Später“ list for this captain. False until it says so. */
let skipListStored = false;
/** One write after the other: skip and „Doch machen“ must not swap places. */
let skipQueue: Promise<void> = Promise.resolve();

function clearActivationSessionFlags(): void {
  activationServerFlags = {
    loaded: false,
    dismissed: false,
    completionSeen: false,
  };
  activationForceOpen = false;
  activationPrefsDirty = false;
  skipWritesInFlight = 0;
  skipGeneration += 1;
  skipListStored = false;
}

/** Switch the storage captain. A previous captain's dismiss must not leak. */
function assignActivationStorageUserId(userId: string | null): boolean {
  const next = userId?.trim() || null;
  if (activationStorageUserId === next) return false;
  activationStorageUserId = next;
  clearActivationSessionFlags();
  return true;
}

/** Apply server Einrichten prefs. No-op while a dismiss or resume POST is in flight. */
export function bindActivationServerFlags(next: ActivationServerFlags): void {
  if (activationPrefsDirty) return;
  const keepDismiss = !next.dismissed && readPending(DISMISS_PENDING_KEY);
  const dismissed = next.dismissed || keepDismiss;
  if (next.dismissed) writePending(DISMISS_PENDING_KEY, false);
  const resolved: ActivationServerFlags = {
    loaded: true,
    dismissed,
    completionSeen: next.completionSeen,
  };
  const same =
    activationServerFlags.loaded === resolved.loaded &&
    activationServerFlags.dismissed === resolved.dismissed &&
    activationServerFlags.completionSeen === resolved.completionSeen;
  activationServerFlags = resolved;
  if (
    typeof window !== "undefined" &&
    readFlag(BRIDGE_ACTIVATION_DISMISSED_KEY) !== dismissed
  ) {
    writeFlag(BRIDGE_ACTIVATION_DISMISSED_KEY, dismissed);
    return;
  }
  if (!same && typeof window !== "undefined") {
    window.dispatchEvent(new Event(BRIDGE_ACTIVATION_CHANGE_EVENT));
  }
}

/** Test helper. */
export function resetActivationServerFlagsForTests(): void {
  clearActivationSessionFlags();
}

/** Confirmed household-name step (after save). Independent of skip map. */
export const BRIDGE_ACTIVATION_HOUSEHOLD_NAME_KEY =
  "captain.bridge.activation-checklist.v5.household-name";

const SERVER_CLIENT_STATE: ActivationClientState = {
  dismissed: false,
  skipped: {},
  journeyActive: false,
  householdNameConfirmed: false,
  confirmedHouseholdName: null,
};

function readFlag(baseKey: string): boolean {
  if (typeof window === "undefined") return false;
  const key = scopedStorageKey(baseKey);
  if (!key) return false;
  try {
    return window.localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeFlag(baseKey: string, value: boolean): void {
  if (typeof window === "undefined") return;
  const key = scopedStorageKey(baseKey);
  if (!key) return;
  try {
    if (value) {
      window.localStorage.setItem(key, "1");
    } else {
      window.localStorage.removeItem(key);
    }
    window.dispatchEvent(new Event(BRIDGE_ACTIVATION_CHANGE_EVENT));
  } catch {
    // Private browsing — ignore.
  }
}

function readStepMap(baseKey: string): Partial<Record<ActivationStepId, true>> {
  if (typeof window === "undefined") return {};
  const key = scopedStorageKey(baseKey);
  if (!key) return {};
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    const out: Partial<Record<ActivationStepId, true>> = {};
    for (const mapKey of Object.keys(parsed as object)) {
      if (isActivationStepId(mapKey)) out[mapKey] = true;
    }
    return out;
  } catch {
    return {};
  }
}

function writeStepMap(
  baseKey: string,
  map: Partial<Record<ActivationStepId, true>>,
): void {
  if (typeof window === "undefined") return;
  const key = scopedStorageKey(baseKey);
  if (!key) return;
  try {
    if (Object.keys(map).length === 0) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, JSON.stringify(map));
    }
    window.dispatchEvent(new Event(BRIDGE_ACTIVATION_CHANGE_EVENT));
  } catch {
    // Private browsing — ignore.
  }
}

export function isActivationStepId(value: string): value is ActivationStepId {
  return (ACTIVATION_STEP_IDS as readonly string[]).includes(value);
}

/** Stored household name. Legacy `"1"` is not a name the captain set. */
function readStoredText(baseKey: string): string | null {
  if (typeof window === "undefined") return null;
  const key = scopedStorageKey(baseKey);
  if (!key) return null;
  try {
    const raw = window.localStorage.getItem(key)?.trim() ?? "";
    if (!raw || raw === "1") return null;
    return raw;
  } catch {
    return null;
  }
}

function writeStoredText(baseKey: string, value: string | null): void {
  if (typeof window === "undefined") return;
  const key = scopedStorageKey(baseKey);
  if (!key) return;
  try {
    const trimmed = value?.trim() ?? "";
    if (!trimmed || trimmed === "1") window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, trimmed);
    window.dispatchEvent(new Event(BRIDGE_ACTIVATION_CHANGE_EVENT));
  } catch {
    // Private browsing — ignore.
  }
}

function clientStateKey(state: ActivationClientState): string {
  const skips = Object.keys(state.skipped).sort().join(",");
  return `${state.dismissed ? 1 : 0}|${skips}|${state.journeyActive ? 1 : 0}|${state.confirmedHouseholdName ?? ""}|${state.completionSeen ? 1 : 0}|${state.serverPrefsLoaded ? 1 : 0}|${state.forceOpen ? 1 : 0}`;
}

const activationClientStateCache = createKeyedObjectSnapshotCache(
  (): ActivationClientState => {
    const confirmedHouseholdName = readStoredText(
      BRIDGE_ACTIVATION_HOUSEHOLD_NAME_KEY,
    );
    const localDismissed = readFlag(BRIDGE_ACTIVATION_DISMISSED_KEY);
    return {
      dismissed: activationServerFlags.loaded
        ? activationServerFlags.dismissed
        : localDismissed,
      skipped: readStepMap(BRIDGE_ACTIVATION_SKIPPED_KEY),
      journeyActive: readFlag(BRIDGE_ACTIVATION_JOURNEY_KEY),
      householdNameConfirmed: Boolean(confirmedHouseholdName),
      confirmedHouseholdName,
      completionSeen: activationServerFlags.completionSeen,
      serverPrefsLoaded: activationServerFlags.loaded,
      forceOpen: activationForceOpen,
    };
  },
  clientStateKey,
  SERVER_CLIENT_STATE,
);

export function getActivationClientState(): ActivationClientState {
  return activationClientStateCache.getClientSnapshot();
}

export function getActivationServerState(): ActivationClientState {
  return activationClientStateCache.getServerSnapshot();
}

export function subscribeActivationChecklist(onChange: () => void): () => void {
  const handler = () => onChange();
  window.addEventListener(BRIDGE_ACTIVATION_CHANGE_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(BRIDGE_ACTIVATION_CHANGE_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}

const SETUP_PROGRESS_URL = "/api/bridge/setup-progress";
const DISMISS_PENDING_KEY = "captain.bridge.setup-dismiss-pending";
const SKIP_PENDING_KEY = "captain.bridge.setup-skip-pending";
const PENDING_MS = 15_000;

/** A write that a reload may have overtaken. Trusted for a few seconds. */
function readPending(key: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return false;
    const at = Number(raw);
    if (!Number.isFinite(at) || Date.now() - at > PENDING_MS) {
      window.sessionStorage.removeItem(key);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function writePending(key: string, on: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (on) {
      window.sessionStorage.setItem(key, String(Date.now()));
    } else {
      window.sessionStorage.removeItem(key);
    }
  } catch {
    // Private browsing — the POST still runs.
  }
}

/** Record a dismiss, finish, or CTA. No-op without a browser. */
export function postSetupChecklistAction(body: {
  action: "dismiss" | "resume" | "completion-seen" | "card-seen" | "cta";
  stepId?: string;
}): void {
  if (typeof window === "undefined") return;
  activationPrefsDirty = true;
  void fetch(SETUP_PROGRESS_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    credentials: "same-origin",
    keepalive: true,
    body: JSON.stringify(body),
  })
    .catch(() => {
      // Keep the optimistic flag. The next GET reconciles.
    })
    .finally(() => {
      activationPrefsDirty = false;
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event(BRIDGE_ACTIVATION_CHANGE_EVENT));
      }
    });
}

/**
 * Dismiss the card on this device immediately, then store it for every device.
 */
export function dismissActivationChecklist(): void {
  activationPrefsDirty = true;
  activationForceOpen = false;
  activationServerFlags = {
    loaded: true,
    dismissed: true,
    completionSeen: activationServerFlags.completionSeen,
  };
  writePending(DISMISS_PENDING_KEY, true);
  if (!readFlag(BRIDGE_ACTIVATION_JOURNEY_KEY)) {
    writeFlag(BRIDGE_ACTIVATION_JOURNEY_KEY, true);
  }
  writeFlag(BRIDGE_ACTIVATION_DISMISSED_KEY, true);
  postSetupChecklistAction({ action: "dismiss" });
}

/**
 * Show the card again. Counts a reopen only when it was hidden
 * (dismissed, or the finish card already seen).
 */
export function resumeActivationChecklist(options?: {
  countReopen?: boolean;
}): void {
  const wasDismissed = activationServerFlags.loaded
    ? activationServerFlags.dismissed
    : readFlag(BRIDGE_ACTIVATION_DISMISSED_KEY);
  const hidden =
    wasDismissed ||
    (activationServerFlags.loaded &&
      activationServerFlags.completionSeen &&
      !activationForceOpen);
  const count = options?.countReopen ?? hidden;
  activationForceOpen = true;
  writePending(DISMISS_PENDING_KEY, false);
  activationServerFlags = {
    loaded: true,
    dismissed: false,
    completionSeen: activationServerFlags.completionSeen,
  };
  writeFlag(BRIDGE_ACTIVATION_DISMISSED_KEY, false);
  if (count) postSetupChecklistAction({ action: "resume" });
}

/** Stop showing the card on request: the captain put its last step off. */
export function releaseActivationForceOpen(): void {
  if (!activationForceOpen) return;
  activationForceOpen = false;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(BRIDGE_ACTIVATION_CHANGE_EVENT));
  }
}

/**
 * When the picture is fully resolved, clear dismiss so global re-entry
 * (command palette) does not offer a dead “Continue setup”.
 */
export function clearActivationDismissIfResolved(allResolved: boolean): void {
  if (!allResolved) return;
  if (!readFlag(BRIDGE_ACTIVATION_DISMISSED_KEY)) return;
  writeFlag(BRIDGE_ACTIVATION_DISMISSED_KEY, false);
}

/** True when accordion is dismissed (client) — for palette / subtle re-entry. */
export function isActivationChecklistDismissed(): boolean {
  return readFlag(BRIDGE_ACTIVATION_DISMISSED_KEY);
}

type SkipAction =
  | { action: "skip" | "unskip"; stepId: ActivationStepId }
  | { action: "adopt-skips"; stepIds: ActivationStepId[] };

/** Store a „Später“ for every device. The card has already moved on. */
function postSkipAction(body: SkipAction): void {
  if (typeof window === "undefined") return;
  const owner = activationStorageUserId;
  skipWritesInFlight += 1;
  writePending(SKIP_PENDING_KEY, true);
  const send = async () => {
    try {
      // Another captain signed in meanwhile: this list is not theirs.
      if (owner !== activationStorageUserId) return;
      const res = await fetch(SETUP_PROGRESS_URL, {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "same-origin",
        keepalive: true,
        body: JSON.stringify(body),
      });
      if (res.ok && owner === activationStorageUserId) skipListStored = true;
    } catch {
      // Stays on this device. The next GET reconciles.
    } finally {
      skipGeneration += 1;
      skipWritesInFlight = Math.max(0, skipWritesInFlight - 1);
      if (skipWritesInFlight === 0) writePending(SKIP_PENDING_KEY, false);
    }
  };
  // The first write leaves at once, so it survives a page that closes.
  skipQueue = skipWritesInFlight === 1 ? send() : skipQueue.then(send);
}

/** Read before a setup-progress GET; pass it back with that answer. */
export function peekActivationSkipGeneration(): number {
  return skipGeneration;
}

/**
 * Take over the stored „Später“ list. An answer older than the last write here
 * is ignored. A captain with nothing stored yet keeps this browser's list, and
 * the server learns it once.
 */
export function bindActivationServerSkips(
  skippedSteps: readonly string[] | null | undefined,
  generation: number,
): void {
  if (skippedSteps === undefined || !activationStorageUserId) return;
  if (generation !== skipGeneration) return;
  // Counted here as well: the pending mark needs storage and runs out.
  if (skipWritesInFlight > 0 || readPending(SKIP_PENDING_KEY)) return;
  const local = new Set(
    Object.keys(
      readStepMap(BRIDGE_ACTIVATION_SKIPPED_KEY),
    ) as ActivationStepId[],
  );
  if (skippedSteps === null) {
    if (local.size > 0) {
      postSkipAction({ action: "adopt-skips", stepIds: [...local] });
    }
    return;
  }
  skipListStored = true;
  const stored = skippedSteps.filter(isActivationStepId);
  if (stored.length === local.size && stored.every((id) => local.has(id))) {
    return;
  }
  writeStepMap(
    BRIDGE_ACTIVATION_SKIPPED_KEY,
    Object.fromEntries(stored.map((id) => [id, true as const])),
  );
}

/**
 * Send one change. Until the server is known to hold a list, this browser's
 * whole list goes first: the change alone would start one without the steps
 * put off earlier. The server takes it only while it has none.
 */
function postSkipChange(
  action: "skip" | "unskip",
  stepId: ActivationStepId,
  list: Partial<Record<ActivationStepId, true>>,
): void {
  const stepIds = Object.keys(list).filter(isActivationStepId);
  if (!skipListStored && stepIds.some((id) => id !== stepId)) {
    postSkipAction({ action: "adopt-skips", stepIds });
  }
  postSkipAction({ action, stepId });
}

export function skipActivationStep(id: ActivationStepId): void {
  const next = {
    ...readStepMap(BRIDGE_ACTIVATION_SKIPPED_KEY),
    [id]: true as const,
  };
  writeStepMap(BRIDGE_ACTIVATION_SKIPPED_KEY, next);
  postSkipChange("skip", id, next);
}

/** Restore a skipped step to todo (captain changed their mind). */
export function unskipActivationStep(id: ActivationStepId): void {
  const current = readStepMap(BRIDGE_ACTIVATION_SKIPPED_KEY);
  if (!current[id]) return;
  const next = { ...current };
  delete next[id];
  writeStepMap(BRIDGE_ACTIVATION_SKIPPED_KEY, next);
  postSkipChange("unskip", id, next);
}

/** Call when the setup checklist is shown with open steps. */
export function markActivationJourneyActive(): void {
  if (readFlag(BRIDGE_ACTIVATION_JOURNEY_KEY)) return;
  writeFlag(BRIDGE_ACTIVATION_JOURNEY_KEY, true);
}

/** Remember the name just saved. Empty clears it. Defaults do not tick. */
export function confirmActivationHouseholdName(name: string): void {
  writeStoredText(BRIDGE_ACTIVATION_HOUSEHOLD_NAME_KEY, name);
}

/** Core steps count. Bitcoin and invite never block done. */

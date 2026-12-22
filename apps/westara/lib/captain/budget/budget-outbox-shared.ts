export const BUDGET_OUTBOX_OPT_IN_STORAGE_KEY = "captain.budget.outbox.optin";

export type BudgetOutboxOperation =
  | {
      kind: "create";
      payload: Record<string, unknown>;
      tempId: string;
    }
  | {
      kind: "patch";
      id: string;
      payload: Record<string, unknown>;
    }
  | {
      kind: "delete";
      id: string;
    };

export type BudgetOutboxEntry = {
  id?: number;
  createdAt: number;
  /** Auth user id that queued the write; entries from before v2 have none. */
  ownerUserId?: string;
  operation: BudgetOutboxOperation;
};

/**
 * Split queued entries into those the signed-in user may replay and those that
 * must be dropped (legacy unowned or queued by another user on this device).
 */
export function partitionBudgetOutboxEntriesForOwner(
  entries: readonly BudgetOutboxEntry[],
  ownerUserId: string,
): { owned: BudgetOutboxEntry[]; foreign: BudgetOutboxEntry[] } {
  const owned: BudgetOutboxEntry[] = [];
  const foreign: BudgetOutboxEntry[] = [];
  for (const entry of entries) {
    if (entry.ownerUserId === ownerUserId) owned.push(entry);
    else foreign.push(entry);
  }
  return { owned, foreign };
}

export const BUDGET_OUTBOX_OWNER_STORAGE_KEY = "captain.budget.outbox.owner";

export function readBudgetOutboxStoredOwner(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(BUDGET_OUTBOX_OWNER_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function writeBudgetOutboxStoredOwner(userId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(BUDGET_OUTBOX_OWNER_STORAGE_KEY, userId);
  } catch {
    // ignore
  }
}

export function isBudgetOutboxOptedIn(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return (
      window.localStorage.getItem(BUDGET_OUTBOX_OPT_IN_STORAGE_KEY) === "1"
    );
  } catch {
    return false;
  }
}

export function enableBudgetOutboxOptIn(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(BUDGET_OUTBOX_OPT_IN_STORAGE_KEY, "1");
  } catch {
    // ignore
  }
}

export function disableBudgetOutboxOptIn(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(BUDGET_OUTBOX_OPT_IN_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export const BUDGET_OUTBOX_LAST_SYNC_STORAGE_KEY =
  "captain.budget.outbox.lastSync";

/** Dispatched after one or more queued budget writes sync successfully. */
export const BUDGET_OUTBOX_FLUSHED_EVENT = "captain:budget-outbox-flushed";

/** Captain chose the server row — drop the optimistic inbox overlay for `id`. */
export const BUDGET_OUTBOX_DISCARDED_EVENT = "captain:budget-outbox-discarded";

export type BudgetOutboxDiscardedDetail = {
  id: string;
  payee?: string;
  amount?: number;
  category?: string;
  flow?: string;
};

export function readBudgetOutboxLastSync(): number | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(
      BUDGET_OUTBOX_LAST_SYNC_STORAGE_KEY,
    );
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function writeBudgetOutboxLastSync(timestamp: number): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      BUDGET_OUTBOX_LAST_SYNC_STORAGE_KEY,
      String(timestamp),
    );
  } catch {
    // ignore
  }
}

/** Per-user outbox localStorage keys (opt-in is a device preference and stays). */
export function clearBudgetOutboxUserStorage(): void {
  if (typeof window === "undefined") return;
  for (const key of [
    BUDGET_OUTBOX_LAST_SYNC_STORAGE_KEY,
    BUDGET_OUTBOX_OWNER_STORAGE_KEY,
  ]) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // ignore
    }
  }
}

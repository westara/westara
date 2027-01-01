import {
  mergeCreateInputWithPatch,
  mergePatchInputs,
} from "@/lib/captain/budget/budget-outbox-coalesce-shared";
import {
  type BudgetOutboxConflict,
  budgetOutboxFlushShouldStop,
  clearBudgetOutboxConflicts,
  extractLocalConflictFields,
  readBudgetOutboxConflicts,
  writeBudgetOutboxConflicts,
} from "@/lib/captain/budget/budget-outbox-conflict-shared";
import { getBudgetOutboxDb } from "@/lib/captain/budget/budget-outbox-db";
import type {
  BudgetOutboxEntry,
  BudgetOutboxOperation,
} from "@/lib/captain/budget/budget-outbox-shared";
import {
  BUDGET_OUTBOX_FLUSHED_EVENT,
  clearBudgetOutboxUserStorage,
  partitionBudgetOutboxEntriesForOwner,
  readBudgetOutboxStoredOwner,
  writeBudgetOutboxLastSync,
  writeBudgetOutboxStoredOwner,
} from "@/lib/captain/budget/budget-outbox-shared";
import {
  BudgetTransactionApiError,
  createBudgetTransactionClient as createBudgetTransactionOnline,
  deleteBudgetTransactionClient as deleteBudgetTransactionOnline,
  isRetriableBudgetTransactionError,
  patchBudgetTransactionClient as patchBudgetTransactionOnline,
} from "@/lib/captain/budget/budget-transactions-client-shared";
import {
  type BudgetTransactionCreateInput,
  type BudgetTransactionPatchInput,
  type BudgetTransactionRow,
  isBudgetTransactionTempId,
} from "@/lib/captain/budget/budget-transactions-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

function tempBudgetTransactionRow(
  input: BudgetTransactionCreateInput,
  tempId: string,
): BudgetTransactionRow {
  const now = new Date().toISOString();
  return {
    id: tempId,
    date: input.date,
    payee: input.payee ?? "",
    amount: input.amount,
    flow: input.flow ?? "expense",
    category: input.category,
    notes: input.notes ?? null,
    accountId: input.accountId ?? null,
    statementId: input.statementId ?? null,
    importHash: input.importHash ?? null,
    importNote: input.importNote ?? null,
    cleared: input.cleared ?? false,
    transferPairId: null,
    createdAt: now,
    updatedAt: now,
  };
}

function applyPatchToRow(
  prior: BudgetTransactionRow,
  patch: BudgetTransactionPatchInput,
): BudgetTransactionRow {
  const now = new Date().toISOString();
  return {
    ...prior,
    date: patch.date ?? prior.date,
    payee: patch.payee ?? prior.payee,
    amount: patch.amount ?? prior.amount,
    flow: patch.flow ?? prior.flow,
    category: patch.category ?? prior.category,
    notes: patch.notes !== undefined ? (patch.notes ?? null) : prior.notes,
    accountId:
      patch.accountId !== undefined
        ? (patch.accountId ?? null)
        : prior.accountId,
    importNote:
      patch.importNote !== undefined
        ? (patch.importNote ?? null)
        : prior.importNote,
    updatedAt: now,
  };
}

let outboxOwnerUserId: string | null = null;

/**
 * Offline PWA launches cannot fetch the session, so queueing falls back to the
 * last signed-in owner (cleared on sign-out). Flushing still needs the live user.
 */
function currentOutboxOwner(): string | null {
  if (outboxOwnerUserId) return outboxOwnerUserId;
  if (typeof window === "undefined") return null;
  return readBudgetOutboxStoredOwner();
}

function requireOutboxOwner(): string {
  const owner = currentOutboxOwner();
  if (!owner) {
    throw new BudgetTransactionApiError(
      "Offline budget changes need an active session — reload and try again.",
      401,
    );
  }
  return owner;
}

async function dropForeignOutboxEntries(ownerUserId: string): Promise<void> {
  const database = getBudgetOutboxDb();
  const all = await database.queue.toArray();
  const { foreign } = partitionBudgetOutboxEntriesForOwner(all, ownerUserId);
  const ids = foreign.flatMap((entry) => (entry.id == null ? [] : [entry.id]));
  if (ids.length === 0) return;
  console.warn("[budget-outbox] dropped entries not owned by session user", {
    count: ids.length,
  });
  await database.queue.bulkDelete(ids);
}

/**
 * Bind the outbox to the signed-in user. A different stored owner means another
 * captain used this device — their conflicts and sync stamp are dropped here,
 * their queued entries on the next flush.
 */
export function setBudgetOutboxOwner(userId: string | null): void {
  outboxOwnerUserId = userId;
  if (!userId || typeof window === "undefined") return;
  if (readBudgetOutboxStoredOwner() !== userId) {
    clearBudgetOutboxConflicts();
    clearBudgetOutboxUserStorage();
    writeBudgetOutboxStoredOwner(userId);
  }
}

/** Wipe queued writes, conflicts and sync stamp — call on sign-out. */
export async function clearBudgetOutboxLocalState(): Promise<void> {
  outboxOwnerUserId = null;
  clearBudgetOutboxConflicts();
  clearBudgetOutboxUserStorage();
  if (typeof indexedDB === "undefined") return;
  await getBudgetOutboxDb().queue.clear();
}

async function readOwnedPending(): Promise<BudgetOutboxEntry[]> {
  const owner = currentOutboxOwner();
  if (!owner) return [];
  const pending = await getBudgetOutboxDb()
    .queue.orderBy("createdAt")
    .toArray();
  return partitionBudgetOutboxEntriesForOwner(pending, owner).owned;
}

export async function enqueueBudgetOutboxOperation(
  operation: BudgetOutboxOperation,
): Promise<void> {
  const entry: BudgetOutboxEntry = {
    createdAt: Date.now(),
    ownerUserId: requireOutboxOwner(),
    operation,
  };
  await getBudgetOutboxDb().queue.add(entry);
}

async function pushOutboxConflict(
  entry: BudgetOutboxEntry,
  message: string,
): Promise<void> {
  if (entry.id == null || typeof window === "undefined") return;
  const existing = readBudgetOutboxConflicts();
  if (existing.some((item) => item.entryId === entry.id)) return;

  const conflict: BudgetOutboxConflict = {
    entryId: entry.id,
    operation: entry.operation,
    message,
    ...extractLocalConflictFields(entry.operation),
  };

  const op = entry.operation;
  if (op.kind === "patch") {
    try {
      const res = await fetch(
        withHouseholdPersonQuery(`/api/budget/transactions/${op.id}`),
      );
      const data = (await res.json().catch(() => null)) as {
        row?: BudgetTransactionRow;
      } | null;
      if (data?.row) {
        conflict.serverPayee = data.row.payee;
        conflict.serverAmount = data.row.amount;
        conflict.serverCategory = data.row.category;
        conflict.serverFlow = data.row.flow;
      }
    } catch {
      // keep message-only conflict
    }
  }

  writeBudgetOutboxConflicts([...existing, conflict]);
  window.dispatchEvent(new Event("captain:budget-outbox-conflict"));
}

let flushInFlight: Promise<number> | null = null;

function conflictMessageFromError(error: unknown): string {
  if (error instanceof BudgetTransactionApiError && error.message.trim()) {
    return error.message;
  }
  return "This budget edit could not sync — the server may have a different version.";
}

export type FlushBudgetOutboxOptions = {
  /** Keep-mine retry. Other conflicted entries still block the queue. */
  retryEntryId?: number;
};

async function flushBudgetOutboxInner(
  options?: FlushBudgetOutboxOptions,
): Promise<number> {
  if (!outboxOwnerUserId) return 0;
  await dropForeignOutboxEntries(outboxOwnerUserId);
  const database = getBudgetOutboxDb();
  const pending = await readOwnedPending();
  const conflictEntryIds = new Set(
    readBudgetOutboxConflicts().map((item) => item.entryId),
  );
  let flushed = 0;

  for (const entry of pending) {
    if (
      budgetOutboxFlushShouldStop(
        entry.id,
        conflictEntryIds,
        options?.retryEntryId,
      )
    ) {
      // Leave the contested write queued until the captain retries or discards.
      break;
    }
    const op = entry.operation;
    try {
      if (op.kind === "create") {
        await createBudgetTransactionOnline(
          op.payload as BudgetTransactionCreateInput,
        );
      } else if (op.kind === "patch") {
        // Never flush patches against offline temp ids (coalesce should have folded them).
        if (isBudgetTransactionTempId(op.id)) {
          if (entry.id != null) await database.queue.delete(entry.id);
          flushed += 1;
          continue;
        }
        await patchBudgetTransactionOnline(
          op.id,
          op.payload as BudgetTransactionPatchInput,
        );
      } else {
        if (isBudgetTransactionTempId(op.id)) {
          if (entry.id != null) await database.queue.delete(entry.id);
          flushed += 1;
          continue;
        }
        await deleteBudgetTransactionOnline(op.id);
      }
      if (entry.id != null) {
        await database.queue.delete(entry.id);
      }
      flushed += 1;
    } catch (error) {
      if (isRetriableBudgetTransactionError(error)) {
        break;
      }
      // Permanent / conflict — surface in conflict sheet; stop so order is preserved.
      await pushOutboxConflict(entry, conflictMessageFromError(error));
      break;
    }
  }

  if (flushed > 0) {
    writeBudgetOutboxLastSync(Date.now());
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event(BUDGET_OUTBOX_FLUSHED_EVENT));
    }
  }

  return flushed;
}

export async function flushBudgetOutbox(
  options?: FlushBudgetOutboxOptions,
): Promise<number> {
  if (flushInFlight) {
    const pending = flushInFlight;
    // Automatic sync can share the in-flight flush. A keep-mine retry must
    // not join a flush that stops at the conflict.
    if (options?.retryEntryId == null) return pending;
    await pending.catch(() => 0);
  }
  const run = flushBudgetOutboxInner(options).finally(() => {
    if (flushInFlight === run) flushInFlight = null;
  });
  flushInFlight = run;
  return run;
}

export async function getBudgetOutboxQueueCount(): Promise<number> {
  return (await readOwnedPending()).length;
}

/** Undo an offline create before sync — removes the queued operation, not the API. */
export async function removeBudgetOutboxCreateByTempId(
  tempId: string,
): Promise<boolean> {
  const database = getBudgetOutboxDb();
  const pending = await readOwnedPending();
  for (const entry of pending) {
    const op = entry.operation;
    if (op.kind === "create" && op.tempId === tempId && entry.id != null) {
      await database.queue.delete(entry.id);
      return true;
    }
  }
  return false;
}

/** Undo a queued patch before sync. */
export async function removeBudgetOutboxPatchForId(
  id: string,
): Promise<boolean> {
  const database = getBudgetOutboxDb();
  const pending = await readOwnedPending();
  for (const entry of pending) {
    const op = entry.operation;
    if (op.kind === "patch" && op.id === id && entry.id != null) {
      await database.queue.delete(entry.id);
      return true;
    }
  }
  return false;
}

/** Undo a queued delete before sync. */
export async function removeBudgetOutboxDeleteForId(
  id: string,
): Promise<boolean> {
  const database = getBudgetOutboxDb();
  const pending = await readOwnedPending();
  for (const entry of pending) {
    const op = entry.operation;
    if (op.kind === "delete" && op.id === id && entry.id != null) {
      await database.queue.delete(entry.id);
      return true;
    }
  }
  return false;
}

async function enqueueCreate(
  input: BudgetTransactionCreateInput,
): Promise<BudgetTransactionRow> {
  const tempId = `temp-${crypto.randomUUID()}`;
  await enqueueBudgetOutboxOperation({
    kind: "create",
    tempId,
    payload: input as unknown as Record<string, unknown>,
  });
  return tempBudgetTransactionRow(input, tempId);
}

export async function createBudgetTransactionWithOutbox(
  input: BudgetTransactionCreateInput,
  options: { useOutbox: boolean },
): Promise<BudgetTransactionRow> {
  if (!options.useOutbox) {
    return createBudgetTransactionOnline(input);
  }
  if (navigator.onLine) {
    try {
      return await createBudgetTransactionOnline(input);
    } catch (error) {
      if (!isRetriableBudgetTransactionError(error)) throw error;
    }
  }
  return enqueueCreate(input);
}

/**
 * Fold a patch into a pending offline create so we never flush
 * PATCH /transactions/temp-….
 */
async function coalescePatchIntoPendingCreate(
  tempId: string,
  patch: BudgetTransactionPatchInput,
): Promise<boolean> {
  const database = getBudgetOutboxDb();
  const pending = await readOwnedPending();
  for (const entry of pending) {
    const op = entry.operation;
    if (op.kind !== "create" || op.tempId !== tempId || entry.id == null) {
      continue;
    }
    const merged = mergeCreateInputWithPatch(
      op.payload as BudgetTransactionCreateInput,
      patch,
    );
    await database.queue.update(entry.id, {
      operation: {
        kind: "create",
        tempId,
        payload: merged as unknown as Record<string, unknown>,
      },
    });
    return true;
  }
  return false;
}

/** Merge with an existing queued patch for the same server id. */
async function coalescePatchIntoPendingPatch(
  id: string,
  patch: BudgetTransactionPatchInput,
): Promise<boolean> {
  const database = getBudgetOutboxDb();
  const pending = await readOwnedPending();
  for (const entry of pending) {
    const op = entry.operation;
    if (op.kind !== "patch" || op.id !== id || entry.id == null) continue;
    const merged = mergePatchInputs(
      op.payload as BudgetTransactionPatchInput,
      patch,
    );
    await database.queue.update(entry.id, {
      operation: {
        kind: "patch",
        id,
        payload: merged as unknown as Record<string, unknown>,
      },
    });
    return true;
  }
  return false;
}

export async function patchBudgetTransactionWithOutbox(
  id: string,
  patch: BudgetTransactionPatchInput,
  options: { useOutbox: boolean; prior: BudgetTransactionRow },
): Promise<BudgetTransactionRow> {
  if (!options.useOutbox) {
    if (isBudgetTransactionTempId(id)) {
      throw new BudgetTransactionApiError(
        "This transaction is still syncing — try again in a moment.",
        409,
      );
    }
    return patchBudgetTransactionOnline(id, patch);
  }

  // Offline-created row: never queue a real PATCH against temp-*.
  if (isBudgetTransactionTempId(id)) {
    const folded = await coalescePatchIntoPendingCreate(id, patch);
    if (!folded) {
      throw new BudgetTransactionApiError(
        "Could not update offline transaction — create may have already synced.",
        409,
      );
    }
    return applyPatchToRow(options.prior, patch);
  }

  if (navigator.onLine) {
    try {
      return await patchBudgetTransactionOnline(id, patch);
    } catch (error) {
      if (!isRetriableBudgetTransactionError(error)) throw error;
    }
  }

  const coalesced = await coalescePatchIntoPendingPatch(id, patch);
  if (!coalesced) {
    await enqueueBudgetOutboxOperation({
      kind: "patch",
      id,
      payload: patch as unknown as Record<string, unknown>,
    });
  }
  return applyPatchToRow(options.prior, patch);
}

/**
 * Undo a saved patch by writing the old values back. A patch that still waits
 * is changed in place, so its other edits stay and it cannot sync the undone
 * value later.
 */
export async function revertBudgetTransactionPatchWithOutbox(
  id: string,
  patch: BudgetTransactionPatchInput,
  options: { useOutbox: boolean; prior: BudgetTransactionRow },
): Promise<BudgetTransactionRow> {
  if (
    options.useOutbox &&
    !isBudgetTransactionTempId(id) &&
    (await coalescePatchIntoPendingPatch(id, patch))
  ) {
    return applyPatchToRow(options.prior, patch);
  }
  return patchBudgetTransactionWithOutbox(id, patch, options);
}

export async function deleteBudgetTransactionWithOutbox(
  id: string,
  options: { useOutbox: boolean; prior: BudgetTransactionRow },
): Promise<BudgetTransactionRow> {
  if (!options.useOutbox) {
    if (isBudgetTransactionTempId(id)) {
      throw new BudgetTransactionApiError(
        "This transaction is still syncing — try again in a moment.",
        409,
      );
    }
    return deleteBudgetTransactionOnline(id);
  }

  // Offline create not yet synced — drop the create queue entry entirely.
  if (isBudgetTransactionTempId(id)) {
    const removed = await removeBudgetOutboxCreateByTempId(id);
    if (!removed) {
      throw new BudgetTransactionApiError(
        "Could not remove offline transaction — it may have already synced.",
        409,
      );
    }
    return options.prior;
  }

  if (navigator.onLine) {
    try {
      return await deleteBudgetTransactionOnline(id);
    } catch (error) {
      if (!isRetriableBudgetTransactionError(error)) throw error;
    }
  }
  // Drop any pending patches for this id — delete wins.
  await removeBudgetOutboxPatchForId(id);
  await enqueueBudgetOutboxOperation({ kind: "delete", id });
  return options.prior;
}

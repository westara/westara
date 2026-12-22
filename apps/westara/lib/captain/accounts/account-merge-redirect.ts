import "server-only";

import { and, eq, inArray, isNull } from "drizzle-orm";

import type { CaptainDb } from "@/lib/db";
import { accountMergeBatches, accounts } from "@/lib/db/domain-schema";

/** Longest keep → keep chain we follow (merge B→A, then A→C, …). */
const MAX_MERGE_HOPS = 8;

/**
 * Booking writes that still target an account merged away (a sync that read
 * the link before the merge, a queued import) go to the account that stayed.
 * Only inactive accounts with an open (not undone, not purged) merge batch
 * are redirected; everything else maps to itself. Call under the merge lock.
 */
export async function resolveMergedAccountTargets(
  db: CaptainDb,
  userId: string,
  accountIds: Iterable<string>,
): Promise<Map<string, string>> {
  const ids = [...new Set(accountIds)].filter(Boolean);
  const out = new Map<string, string>(ids.map((id) => [id, id]));
  if (ids.length === 0) return out;
  const inactive = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(
      and(
        eq(accounts.userId, userId),
        inArray(accounts.id, ids),
        eq(accounts.isActive, false),
      ),
    );
  if (inactive.length === 0) return out;
  const open = await db
    .select({
      keepAccountId: accountMergeBatches.keepAccountId,
      dropAccountSnapshot: accountMergeBatches.dropAccountSnapshot,
      createdAt: accountMergeBatches.createdAt,
    })
    .from(accountMergeBatches)
    .where(
      and(
        eq(accountMergeBatches.userId, userId),
        isNull(accountMergeBatches.restoredAt),
        isNull(accountMergeBatches.purgedAt),
      ),
    );
  const keepByDrop = new Map<string, string>();
  for (const batch of [...open].sort(
    (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
  )) {
    const dropId = (batch.dropAccountSnapshot as { id?: unknown } | null)?.id;
    if (typeof dropId === "string") keepByDrop.set(dropId, batch.keepAccountId);
  }
  for (const { id } of inactive) {
    let target = id;
    for (let hop = 0; hop < MAX_MERGE_HOPS; hop++) {
      const next = keepByDrop.get(target);
      if (!next || next === target) break;
      target = next;
    }
    out.set(id, target);
  }
  return out;
}

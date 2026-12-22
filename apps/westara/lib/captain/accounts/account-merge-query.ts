import "server-only";

import { and, eq, gt, inArray, isNull } from "drizzle-orm";

import { DomainError } from "@/lib/api/domain-error-shared";
import { loadMergeContext } from "@/lib/captain/accounts/account-merge-model";
import {
  type AccountMergeOpenBatch,
  type AccountMergePreview,
  buildAccountMergePreview,
} from "@/lib/captain/accounts/account-merge-preview-shared";
import {
  accountMergeDefaultKeepId,
  planAccountMerge,
} from "@/lib/captain/accounts/account-merge-shared";
import { withUserDb } from "@/lib/db";
import { accountMergeBatches, accounts } from "@/lib/db/domain-schema";

function asDropAccountId(snapshot: unknown): string {
  if (!snapshot || typeof snapshot !== "object") return "";
  const id = (snapshot as { id?: unknown }).id;
  return typeof id === "string" ? id : "";
}

function iso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

export async function listOpenAccountMerges(
  actorUserId: string,
): Promise<AccountMergeOpenBatch[]> {
  return withUserDb(actorUserId, async (db) => {
    const rows = await db
      .select({
        id: accountMergeBatches.id,
        keepAccountId: accountMergeBatches.keepAccountId,
        dropAccountSnapshot: accountMergeBatches.dropAccountSnapshot,
        createdAt: accountMergeBatches.createdAt,
        restoreUntil: accountMergeBatches.restoreUntil,
      })
      .from(accountMergeBatches)
      .where(
        and(
          eq(accountMergeBatches.userId, actorUserId),
          isNull(accountMergeBatches.restoredAt),
          isNull(accountMergeBatches.purgedAt),
          gt(accountMergeBatches.restoreUntil, new Date()),
        ),
      );
    return rows.map((row) => ({
      id: row.id,
      keepAccountId: row.keepAccountId,
      dropAccountId: asDropAccountId(row.dropAccountSnapshot),
      createdAt: iso(row.createdAt),
      restoreUntil: iso(row.restoreUntil),
    }));
  });
}

export async function previewAccountMerge(input: {
  actorUserId: string;
  accountId: string;
  partnerAccountId: string;
  keepAccountId?: string | null;
}): Promise<AccountMergePreview> {
  if (input.accountId === input.partnerAccountId) {
    throw new DomainError("ACCOUNT_MERGE_SAME_ACCOUNT", { httpStatus: 400 });
  }
  return withUserDb(input.actorUserId, async (db) => {
    const stubs = await db
      .select({ id: accounts.id, createdAt: accounts.createdAt })
      .from(accounts)
      .where(
        and(
          eq(accounts.userId, input.actorUserId),
          inArray(accounts.id, [input.accountId, input.partnerAccountId]),
        ),
      );
    if (stubs.length !== 2) {
      throw new DomainError("CAPTAIN_ACCOUNT_NOT_FOUND", { httpStatus: 404 });
    }
    const left = stubs[0];
    const right = stubs[1];
    if (!left || !right) {
      throw new DomainError("CAPTAIN_ACCOUNT_NOT_FOUND", { httpStatus: 404 });
    }
    const blank = {
      userId: input.actorUserId,
      name: "",
      accountType: "bank_cash",
      nativeCurrency: "EUR",
    };
    const defaultKeep = accountMergeDefaultKeepId(
      { ...blank, id: left.id, createdAt: iso(left.createdAt) },
      { ...blank, id: right.id, createdAt: iso(right.createdAt) },
    );
    const requested = input.keepAccountId;
    const keepId =
      requested === input.accountId || requested === input.partnerAccountId
        ? requested
        : defaultKeep;
    const dropId =
      keepId === input.accountId ? input.partnerAccountId : input.accountId;
    const loaded = await loadMergeContext(
      db,
      input.actorUserId,
      keepId,
      dropId,
    );
    const plan = planAccountMerge(
      loaded.keep,
      loaded.drop,
      loaded.bookings,
      loaded.links,
    );
    if (!plan.ok) {
      throw new DomainError(`ACCOUNT_MERGE_${plan.reason?.toUpperCase()}`, {
        httpStatus: plan.reason === "owner" ? 403 : 409,
      });
    }
    const preview = buildAccountMergePreview(
      plan,
      loaded.keep,
      loaded.drop,
      loaded.bookings,
    );
    if (!preview) {
      throw new DomainError("ACCOUNT_MERGE_NOT_FOUND", { httpStatus: 404 });
    }
    return preview;
  });
}

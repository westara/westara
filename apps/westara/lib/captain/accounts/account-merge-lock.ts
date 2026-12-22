import "server-only";

import { sql } from "drizzle-orm";

import { accountMergeAdvisoryLockKey } from "@/lib/captain/accounts/account-merge-shared";
import type { CaptainDb } from "@/lib/db";

/** Same transaction lock for merge and for Holen booking writes. */
export async function lockAccountMergeTx(
  db: CaptainDb,
  userId: string,
): Promise<void> {
  await db.execute(
    sql`select pg_advisory_xact_lock(hashtext(${accountMergeAdvisoryLockKey(userId)}))`,
  );
}

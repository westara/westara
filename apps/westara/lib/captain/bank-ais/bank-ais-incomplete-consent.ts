import "server-only";

import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";

import { bankAisIsAbandonedIncompleteConsent } from "@/lib/captain/bank-ais/bank-ais-shared";
import { withOwnerDb } from "@/lib/db";
import { bankAisConnections } from "@/lib/db/domain-schema";
import { notDemoUserSql } from "@/lib/demo/not-demo-tenant-sql";
import { logger } from "@/lib/logger";

/** Cap so a noisy table cannot turn Ops/cron into a long write. */
const ABANDONED_CONSENT_SCAN_CAP = 200;

/**
 * Revoke first-time Web Forms that never became a vendor login.
 * Live linked remotes are untouched. Metadata only — no IBANs.
 */
export async function healAbandonedIncompleteAisConsents(options?: {
  userIds?: readonly string[];
  now?: Date;
}): Promise<number> {
  const now = options?.now ?? new Date();
  const userIds = options?.userIds?.filter((id) => id.trim()) ?? [];
  if (options?.userIds && userIds.length === 0) return 0;

  return withOwnerDb(async (db) => {
    const filters = [
      inArray(bankAisConnections.status, ["error", "pending"]),
      or(
        isNull(bankAisConnections.vendorConnectionId),
        eq(bankAisConnections.vendorConnectionId, ""),
      ),
      isNull(bankAisConnections.accountId),
      or(
        isNull(bankAisConnections.providerAccountId),
        eq(bankAisConnections.providerAccountId, ""),
      ),
    ];
    if (userIds.length > 0) {
      filters.push(inArray(bankAisConnections.userId, userIds));
    } else {
      // Unscoped Ops and cron scans must not revoke a demo tenant's consent.
      filters.push(notDemoUserSql(sql`${bankAisConnections.userId}`));
    }
    const rows = await db
      .select({
        id: bankAisConnections.id,
        status: bankAisConnections.status,
        vendorConnectionId: bankAisConnections.vendorConnectionId,
        accountId: bankAisConnections.accountId,
        providerAccountId: bankAisConnections.providerAccountId,
        updatedAt: bankAisConnections.updatedAt,
        createdAt: bankAisConnections.createdAt,
      })
      .from(bankAisConnections)
      .where(and(...filters))
      .limit(ABANDONED_CONSENT_SCAN_CAP);

    const ids = rows
      .filter((row) =>
        bankAisIsAbandonedIncompleteConsent(
          {
            status: row.status,
            vendorConnectionId: row.vendorConnectionId,
            accountId: row.accountId,
            providerAccountId: row.providerAccountId,
            updatedAt: row.updatedAt,
            createdAt: row.createdAt,
          },
          now,
        ),
      )
      .map((row) => row.id);
    if (ids.length === 0) return 0;

    await db
      .update(bankAisConnections)
      .set({
        status: "revoked",
        lastError: null,
        updatedAt: now,
      })
      .where(inArray(bankAisConnections.id, ids));

    logger.info("bank_ais.heal_incomplete_consent", {
      count: ids.length,
      scoped: userIds.length > 0,
    });
    return ids.length;
  });
}

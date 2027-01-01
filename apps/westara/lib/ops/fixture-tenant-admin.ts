import "server-only";

import { eq, sql } from "drizzle-orm";

import { deleteAccountVerificationTokens } from "@/lib/auth/verification-token-cleanup";
import { teardownOwnedHouseholdsForUserDelete } from "@/lib/billing/archive-household-billing";
import { withOwnerDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import {
  auditLog,
  emailConsent,
  householdMembers,
  households,
} from "@/lib/db/domain-schema";
import { logger } from "@/lib/logger";
import {
  isDemoTenantEmail,
  isFixtureTenantEmail,
  partitionHouseholdCounts,
} from "@/lib/ops/fixture-tenant-shared";

export type FixtureTenantRow = {
  userId: string;
  email: string;
  householdId: string | null;
  householdName: string | null;
  createdAt: string | null;
};

export type FixtureTenantCensus = {
  totalHouseholds: number;
  fixtureHouseholds: number;
  /** Demo households skipped unless `includeDemo` (not part of real). */
  demoHouseholds: number;
  realHouseholds: number;
  fixtureUsers: number;
  demoUsers: number;
  samples: FixtureTenantRow[];
};

function isPurgeCandidate(
  email: string | null | undefined,
  includeSharedE2eCaptain: boolean,
  includeDemo: boolean,
): boolean {
  if (isDemoTenantEmail(email)) return includeDemo;
  return isFixtureTenantEmail(email, { includeSharedE2eCaptain });
}

async function listCandidateUsers(
  includeSharedE2eCaptain: boolean,
  includeDemo: boolean,
): Promise<
  Array<{
    id: string;
    email: string;
  }>
> {
  return withOwnerDb(async (db) => {
    const rows = await db
      .select({
        id: users.id,
        email: users.email,
      })
      .from(users);
    return rows.filter((row) =>
      isPurgeCandidate(row.email, includeSharedE2eCaptain, includeDemo),
    );
  });
}

/** Census for Ops / CLI — how many households are real vs fixture. */
export async function censusFixtureTenants(options?: {
  includeSharedE2eCaptain?: boolean;
  includeDemo?: boolean;
  sampleLimit?: number;
}): Promise<FixtureTenantCensus> {
  const includeShared = options?.includeSharedE2eCaptain === true;
  const includeDemo = options?.includeDemo === true;
  const sampleLimit = options?.sampleLimit ?? 20;

  return withOwnerDb(async (db) => {
    const [totalRow] = await db
      .select({ value: sql<number>`count(*)::int` })
      .from(households);
    const totalHouseholds = totalRow?.value ?? 0;

    const allHouseholds = await db
      .select({
        householdId: households.id,
        householdName: households.name,
        ownerId: households.ownerId,
        email: users.email,
        isDemo: households.isDemo,
        createdAt: households.createdAt,
      })
      .from(households)
      .leftJoin(users, eq(households.ownerId, users.id));

    const demoHouseholdRows = allHouseholds.filter(
      (row) => row.isDemo || isDemoTenantEmail(row.email),
    );
    const purgeHouseholds = allHouseholds.filter(
      (row) =>
        !row.isDemo && isPurgeCandidate(row.email, includeShared, includeDemo),
    );

    const allUsers = await db
      .select({ id: users.id, email: users.email })
      .from(users);
    const demoUsers = allUsers.filter((row) => isDemoTenantEmail(row.email));
    const fixtureUsers = allUsers.filter((row) =>
      isPurgeCandidate(row.email, includeShared, includeDemo),
    );

    const excludedHouseholds = new Set(
      allHouseholds
        .filter(
          (row) =>
            row.isDemo ||
            isDemoTenantEmail(row.email) ||
            isFixtureTenantEmail(row.email, {
              includeSharedE2eCaptain: includeShared,
            }),
        )
        .map((row) => row.householdId),
    ).size;
    const parts = partitionHouseholdCounts({
      total: totalHouseholds,
      fixture: excludedHouseholds,
    });

    const samples: FixtureTenantRow[] = purgeHouseholds
      .slice(0, sampleLimit)
      .map((row) => ({
        userId: row.ownerId,
        email: row.email ?? "",
        householdId: row.householdId,
        householdName: row.householdName,
        createdAt:
          row.createdAt instanceof Date
            ? row.createdAt.toISOString()
            : row.createdAt
              ? new Date(row.createdAt).toISOString()
              : null,
      }));

    return {
      totalHouseholds: parts.total,
      fixtureHouseholds: purgeHouseholds.length,
      demoHouseholds: demoHouseholdRows.length,
      realHouseholds: parts.real,
      fixtureUsers: fixtureUsers.length,
      demoUsers: demoUsers.length,
      samples,
    };
  });
}

/**
 * Delete fixture users (and owned households via cascade teardown).
 * Does not archive billing snapshots (test junk).
 *
 * @param dryRun default **true** — must pass `dryRun: false` to delete.
 */
export async function deleteFixtureTenants(options?: {
  includeSharedE2eCaptain?: boolean;
  /** Demo logins stay unless this is true. */
  includeDemo?: boolean;
  dryRun?: boolean;
}): Promise<{
  dryRun: boolean;
  deletedUsers: number;
  emails: string[];
}> {
  const includeShared = options?.includeSharedE2eCaptain === true;
  const includeDemo = options?.includeDemo === true;
  const dryRun = options?.dryRun !== false;

  const listed = await listCandidateUsers(includeShared, includeDemo);
  const protectedIds = new Set(
    (
      await withOwnerDb(async (db) =>
        db
          .select({ userId: householdMembers.userId })
          .from(householdMembers)
          .innerJoin(
            households,
            eq(households.id, householdMembers.householdId),
          )
          .where(eq(households.isDemo, true)),
      )
    ).map((row) => row.userId),
  );
  const candidates = listed.filter((user) => {
    if (!protectedIds.has(user.id)) return true;
    return includeDemo && isDemoTenantEmail(user.email);
  });
  const emails = candidates.map((c) => c.email).filter(Boolean);

  if (dryRun) {
    return { dryRun: true, deletedUsers: candidates.length, emails };
  }

  let deletedUsers = 0;
  for (const user of candidates) {
    await withOwnerDb(async (db) => {
      await teardownOwnedHouseholdsForUserDelete(db, user.id, {
        archive: false,
      });
      await db.delete(emailConsent).where(eq(emailConsent.userId, user.id));
      await db.delete(auditLog).where(eq(auditLog.userId, user.id));
      await deleteAccountVerificationTokens(db, user.id);
      await db.delete(users).where(eq(users.id, user.id));
    });
    deletedUsers += 1;
  }

  logger.info("ops.fixture_tenants_deleted", {
    deletedUsers,
    includeSharedE2eCaptain: includeShared,
    includeDemo,
  });

  return { dryRun: false, deletedUsers, emails };
}

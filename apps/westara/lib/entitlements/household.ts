import "server-only";

import { and, desc, eq, sql } from "drizzle-orm";
import { logBillingAnalytics } from "@/lib/billing/billing-analytics";
import { saasHouseholdBillingInsertValues } from "@/lib/billing/signup-trial";
import { type CaptainDb, withServiceDb, withUserDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import {
  householdBilling,
  householdMembers,
  households,
} from "@/lib/db/schema";
import { getDeploymentMode } from "@/lib/deployment/mode";
import type { PlanId } from "@/lib/entitlements/catalog-shared";
import { defaultPlanForDeploymentMode } from "@/lib/entitlements/plans-shared";
import { logger } from "@/lib/logger";

export type PrimaryHousehold = {
  id: string;
  name: string;
  ownerId: string;
  role: "owner" | "admin" | "member" | "viewer";
};

export async function listHouseholdsForUser(
  userId: string,
): Promise<PrimaryHousehold[]> {
  return withUserDb(userId, async (db) => {
    const owned = await db
      .select({
        id: households.id,
        name: households.name,
        ownerId: households.ownerId,
      })
      .from(households)
      .where(eq(households.ownerId, userId));

    const memberships = await db
      .select({
        id: households.id,
        name: households.name,
        ownerId: households.ownerId,
        role: householdMembers.role,
      })
      .from(householdMembers)
      .innerJoin(households, eq(householdMembers.householdId, households.id))
      .where(eq(householdMembers.userId, userId));

    const byId = new Map<string, PrimaryHousehold>();

    for (const row of owned) {
      byId.set(row.id, { ...row, role: "owner" });
    }

    for (const row of memberships) {
      if (byId.has(row.id)) continue;
      byId.set(row.id, {
        id: row.id,
        name: row.name,
        ownerId: row.ownerId,
        role: normalizeHouseholdRole(row.role),
      });
    }

    return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
  });
}

function normalizeHouseholdRole(role: string): PrimaryHousehold["role"] {
  if (role === "owner" || role === "admin" || role === "member") {
    return role;
  }
  return "viewer";
}

/**
 * Owned household first, else any membership. Use for billing, checkout,
 * donations, and ops provisioning. Collaboration data and Haushalt settings
 * (members, invites, leave, remove) use {@link getHouseholdForDataScope}.
 */
export async function getPrimaryHouseholdForUser(
  userId: string,
): Promise<PrimaryHousehold | null> {
  const householdsForUser = await listHouseholdsForUser(userId);
  const owned = householdsForUser.find((h) => h.role === "owner");
  return owned ?? householdsForUser[0] ?? null;
}

/**
 * Household used for captain data reads/writes (budget, actuals, logbook, Bridge)
 * and Haushalt collaboration settings (members, invites, leave, remove).
 * Prefers the most recently joined invited household over a solo bootstrap
 * household so partners who onboard before accepting an invite still see owner
 * data — and can leave that shared household from settings.
 *
 * Billing checkout stays on {@link getPrimaryHouseholdForUser} (owned shell).
 */
export async function getHouseholdForDataScope(
  userId: string,
): Promise<PrimaryHousehold | null> {
  return withUserDb(userId, async (db) => {
    const rows = await db
      .select({
        id: households.id,
        name: households.name,
        ownerId: households.ownerId,
        role: householdMembers.role,
        joinedAt: householdMembers.joinedAt,
      })
      .from(householdMembers)
      .innerJoin(households, eq(householdMembers.householdId, households.id))
      .where(eq(householdMembers.userId, userId))
      .orderBy(desc(householdMembers.joinedAt));

    const invited = rows.filter((row) => row.ownerId !== userId);
    if (invited.length > 0) {
      const row = invited[0];
      return {
        id: row.id,
        name: row.name,
        ownerId: row.ownerId,
        role: normalizeHouseholdRole(row.role),
      };
    }

    const owned = rows.find((row) => row.ownerId === userId);
    if (owned) {
      return {
        id: owned.id,
        name: owned.name,
        ownerId: owned.ownerId,
        role: "owner",
      };
    }

    return null;
  });
}

export async function ensureHouseholdBillingRow(
  db: CaptainDb,
  householdId: string,
  options?: {
    /**
     * True when the user signed up through a valid household invite: keep the
     * personal shell on Free with `signupTrialUsedAt = null` so their personal
     * 34-day Solo trial stays intact if they later start their own household.
     */
    skipSignupTrial?: boolean;
  },
): Promise<void> {
  const mode = getDeploymentMode();
  if (mode === "sovereign") {
    await db
      .insert(householdBilling)
      .values({
        householdId,
        planId: defaultPlanForDeploymentMode(mode),
        billingMode: "none",
      })
      .onConflictDoNothing();
    return;
  }

  if (options?.skipSignupTrial) {
    await db
      .insert(householdBilling)
      .values({
        householdId,
        planId: "saas_free",
        billingMode: "none",
        subscriptionStatus: null,
        compedUntil: null,
        compedNote: null,
        signupTrialUsedAt: null,
      })
      .onConflictDoNothing();
    return;
  }

  const bootstrap = saasHouseholdBillingInsertValues();
  const inserted = await db
    .insert(householdBilling)
    .values({
      householdId,
      planId: bootstrap.planId,
      billingMode: bootstrap.billingMode,
      subscriptionStatus: bootstrap.subscriptionStatus,
      compedUntil: bootstrap.compedUntil,
      compedNote: bootstrap.compedNote,
      signupTrialUsedAt: bootstrap.signupTrialUsedAt,
    })
    .onConflictDoNothing()
    .returning({ householdId: householdBilling.householdId });

  if (inserted.length > 0 && bootstrap.billingMode === "trial") {
    logBillingAnalytics("billing.trial_started", {
      householdId,
      planId: bootstrap.planId,
      subscriptionStatus: bootstrap.subscriptionStatus,
    });
  }
}

async function ensureOwnerMembershipRow(
  db: CaptainDb,
  householdId: string,
  userId: string,
): Promise<void> {
  const [existing] = await db
    .select({ userId: householdMembers.userId })
    .from(householdMembers)
    .where(
      and(
        eq(householdMembers.householdId, householdId),
        eq(householdMembers.userId, userId),
      ),
    )
    .limit(1);
  if (existing) return;

  await db.insert(householdMembers).values({
    householdId,
    userId,
    role: "owner",
  });
}

/** Owner read — catches households tenant RLS may hide from withUserDb. */
async function findOwnedHouseholdForUser(
  userId: string,
): Promise<PrimaryHousehold | null> {
  return withServiceDb(async (db) => {
    const [row] = await db
      .select({
        id: households.id,
        name: households.name,
        ownerId: households.ownerId,
      })
      .from(households)
      .where(eq(households.ownerId, userId))
      .limit(1);

    if (!row) return null;

    await ensureOwnerMembershipRow(db, row.id, userId);
    await ensureHouseholdBillingRow(db, row.id);

    return { ...row, role: "owner" as const };
  });
}

async function createOwnedHousehold(
  userId: string,
  name: string,
  options?: { skipSignupTrial?: boolean },
): Promise<PrimaryHousehold> {
  return withServiceDb(async (db) =>
    db.transaction(async (tx) => {
      const [created] = await tx
        .insert(households)
        .values({
          name,
          ownerId: userId,
        })
        .returning({
          id: households.id,
          name: households.name,
          ownerId: households.ownerId,
        });

      await ensureOwnerMembershipRow(tx, created.id, userId);
      await ensureHouseholdBillingRow(tx, created.id, options);

      return {
        id: created.id,
        name: created.name,
        ownerId: created.ownerId,
        role: "owner" as const,
      };
    }),
  );
}

/**
 * Ensures the user has a household they own — never reuses an invited membership.
 * Use for ops provisioning where comped billing must attach to owner billing.
 */
export async function ensureOwnedHousehold(
  userId: string,
  name?: string | null,
): Promise<PrimaryHousehold> {
  const owned = await findOwnedHouseholdForUser(userId);
  if (owned) return owned;

  return createOwnedHousehold(userId, name?.trim() || "Personal Household");
}

export async function ensurePersonalHousehold(
  userId: string,
  displayName?: string | null,
  options?: { skipSignupTrial?: boolean },
): Promise<PrimaryHousehold> {
  const owned = await findOwnedHouseholdForUser(userId);
  if (owned) return owned;

  const existing = await getPrimaryHouseholdForUser(userId);
  if (existing) {
    await withServiceDb(async (db) => {
      if (existing.role === "owner") {
        await ensureOwnerMembershipRow(db, existing.id, userId);
      }
      await ensureHouseholdBillingRow(db, existing.id, options);
    });
    return existing;
  }

  return createOwnedHousehold(
    userId,
    displayName?.trim() || "Personal Household",
    options,
  );
}

/**
 * Ensure a personal household exists, then apply `name` when the captain owns
 * it. Day-0 create often pre-names from email; onboarding complete must rename.
 * Invited-only memberships are left unchanged (no owned household rename).
 */
export async function ensurePersonalHouseholdNamed(
  userId: string,
  name: string,
): Promise<PrimaryHousehold> {
  const trimmed = name.trim();
  const household = await ensurePersonalHousehold(
    userId,
    trimmed || "Personal Household",
  );

  if (!trimmed || household.name.trim() === trimmed) {
    return household;
  }

  // Only the owned bootstrap / family household — never rename another owner's.
  if (household.ownerId !== userId || household.role !== "owner") {
    return household;
  }

  await withServiceDb(async (db) => {
    await db
      .update(households)
      .set({ name: trimmed })
      .where(
        and(eq(households.id, household.id), eq(households.ownerId, userId)),
      );
  });

  return { ...household, name: trimmed };
}

export async function countUsers(): Promise<number> {
  return withServiceDb(async (db) => {
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(users);
    return row?.count ?? 0;
  });
}

export function parsePlanId(value: string | null | undefined): PlanId {
  const plan = value?.trim();
  if (
    plan === "sovereign_full" ||
    plan === "sovereign_supporter" ||
    plan === "saas_free" ||
    plan === "saas_pro" ||
    plan === "saas_family"
  ) {
    return plan;
  }
  if (value?.trim()) {
    logger.warn("entitlements.invalid_plan_id", { value });
  }
  return defaultPlanForDeploymentMode(getDeploymentMode());
}

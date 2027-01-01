import "server-only";

import { eq } from "drizzle-orm";

import {
  registerCaptainAccount,
  setCaptainPassword,
} from "@/lib/auth/credentials";
import { getPasswordPolicyError } from "@/lib/auth/password";
import { CompedPlanError, grantCompedPlan } from "@/lib/billing/comped-plan";
import type { CompedGrantablePlan } from "@/lib/billing/comped-plan-shared";
import { withServiceDb } from "@/lib/db";
import { profiles, userSettings, users } from "@/lib/db/auth-schema";
import { households } from "@/lib/db/schema";
import { ensureOwnedHousehold } from "@/lib/entitlements/household";
import type { CaptainLocale } from "@/lib/i18n/config";
import {
  defaultDisplayNameFromEmail,
  defaultHouseholdNameFromDisplayName,
  type TestCaptainProvisionResult,
} from "@/lib/ops/test-captain-provision-shared";

export class TestCaptainProvisionError extends Error {
  constructor(
    public code: string,
    message?: string,
  ) {
    super(message ?? code);
    this.name = "TestCaptainProvisionError";
  }
}

/** Ops set-password: a breached password stays a 400, not a 500. */
async function setPasswordOrProvisionError(
  email: string,
  password: string,
): Promise<boolean> {
  try {
    return await setCaptainPassword(email, password);
  } catch (error) {
    if (error instanceof Error && error.message === "BREACHED_PASSWORD") {
      throw new TestCaptainProvisionError("BREACHED_PASSWORD");
    }
    throw error;
  }
}

export type ProvisionTestCaptainInput = {
  email: string;
  password: string;
  plan: CompedGrantablePlan;
  displayName?: string | null;
  householdName?: string | null;
  until?: Date | null;
  note?: string | null;
  skipOnboarding?: boolean;
  locale?: CaptainLocale;
};

async function markEmailVerified(userId: string): Promise<void> {
  await withServiceDb(async (db) => {
    await db
      .update(users)
      .set({ emailVerified: new Date() })
      .where(eq(users.id, userId));
  });
}

async function applyProfileBootstrap(input: {
  userId: string;
  displayName: string;
  skipOnboarding: boolean;
  locale?: CaptainLocale;
}): Promise<void> {
  const now = new Date();
  await withServiceDb(async (db) => {
    await db
      .update(profiles)
      .set({
        displayName: input.displayName,
        ...(input.skipOnboarding ? { onboardingCompletedAt: now } : {}),
        updatedAt: now,
      })
      .where(eq(profiles.id, input.userId));

    await db
      .insert(userSettings)
      .values({
        userId: input.userId,
        locale: input.locale ?? "en",
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: userSettings.userId,
        set: {
          locale: input.locale ?? "en",
          updatedAt: now,
        },
      });
  });
}

async function renameHouseholdIfNeeded(
  householdId: string,
  householdName: string,
): Promise<void> {
  const trimmed = householdName.trim();
  if (!trimmed) return;

  await withServiceDb(async (db) => {
    await db
      .update(households)
      .set({ name: trimmed })
      .where(eq(households.id, householdId));
  });
}

export async function provisionTestCaptain(
  input: ProvisionTestCaptainInput,
): Promise<TestCaptainProvisionResult> {
  const email = input.email.trim().toLowerCase();
  if (!email || !input.password) {
    throw new TestCaptainProvisionError("INVALID_INPUT");
  }

  const policyError = getPasswordPolicyError(input.password, { email });
  if (policyError) {
    throw new TestCaptainProvisionError("WEAK_PASSWORD", policyError);
  }

  const displayName =
    input.displayName?.trim() || defaultDisplayNameFromEmail(email);
  const householdName =
    input.householdName?.trim() ||
    defaultHouseholdNameFromDisplayName(displayName);
  const skipOnboarding = input.skipOnboarding !== false;
  const compedNote =
    input.note?.trim() || "Ops test tenant — complimentary beta access";

  const [existing] = await withServiceDb(async (db) =>
    db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1),
  );

  let userId: string;
  let created = false;

  if (existing) {
    userId = existing.id;
    const updated = await setPasswordOrProvisionError(email, input.password);
    if (!updated) {
      throw new TestCaptainProvisionError("INVALID_INPUT");
    }
    await markEmailVerified(userId);
  } else {
    try {
      const user = await registerCaptainAccount({
        email,
        password: input.password,
        displayName,
        markEmailVerified: true,
        locale: input.locale,
      });
      userId = user.id;
      created = true;
    } catch (error) {
      const code = error instanceof Error ? error.message : "UNKNOWN";
      if (code === "BREACHED_PASSWORD") {
        throw new TestCaptainProvisionError("BREACHED_PASSWORD");
      }
      if (code !== "EMAIL_EXISTS") throw error;

      const [raceExisting] = await withServiceDb(async (db) =>
        db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.email, email))
          .limit(1),
      );
      if (!raceExisting) {
        throw new TestCaptainProvisionError("INVALID_INPUT");
      }
      userId = raceExisting.id;
      await setPasswordOrProvisionError(email, input.password);
      await markEmailVerified(userId);
    }
  }

  await applyProfileBootstrap({
    userId,
    displayName,
    skipOnboarding,
    locale: input.locale,
  });

  const household = await ensureOwnedHousehold(userId, householdName);
  await renameHouseholdIfNeeded(household.id, householdName);

  try {
    await grantCompedPlan({
      householdId: household.id,
      planId: input.plan,
      until: input.until ?? null,
      note: compedNote,
    });
  } catch (error) {
    if (error instanceof CompedPlanError) {
      throw new TestCaptainProvisionError(error.code);
    }
    throw error;
  }

  return {
    userId,
    email,
    householdId: household.id,
    householdName,
    planId: input.plan,
    created,
    skipOnboarding,
  };
}

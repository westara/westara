import "server-only";

import { eq } from "drizzle-orm";

import { withServiceDb } from "@/lib/db";
import { profiles, users } from "@/lib/db/auth-schema";
import { households } from "@/lib/db/domain-schema";
import { isPreferenceWizardEnabled } from "@/lib/onboarding/preference-wizard-shared";
import {
  isPreferenceWizardAlreadyRequired,
  OPS_FORCE_SETUP_STEP,
  type OpsOnboardingReopenResult,
  type OpsPreferenceWizardResetResult,
} from "@/lib/ops/tenant-onboarding-reopen-shared";

export class OpsOnboardingReopenError extends Error {
  readonly code: "NOT_FOUND" | "WIZARD_PARKED";

  constructor(code: "NOT_FOUND" | "WIZARD_PARKED", message: string) {
    super(message);
    this.name = "OpsOnboardingReopenError";
    this.code = code;
  }
}

const HOUSEHOLD_ID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function loadHouseholdOwnerOnboarding(householdId: string) {
  if (!HOUSEHOLD_ID_RE.test(householdId)) {
    throw new OpsOnboardingReopenError("NOT_FOUND", "Household not found");
  }

  return withServiceDb(async (db) => {
    const [row] = await db
      .select({
        householdId: households.id,
        ownerUserId: households.ownerId,
        ownerEmail: users.email,
        onboardingCompletedAt: profiles.onboardingCompletedAt,
        onboardingLastStep: profiles.onboardingLastStep,
        profileId: profiles.id,
      })
      .from(households)
      .innerJoin(users, eq(households.ownerId, users.id))
      .leftJoin(profiles, eq(profiles.id, users.id))
      .where(eq(households.id, householdId))
      .limit(1);

    if (!row) {
      throw new OpsOnboardingReopenError("NOT_FOUND", "Household not found");
    }

    return row;
  });
}

async function bustOnboardingStatusCache(userId: string): Promise<void> {
  // Immediate expire — "max" is SWR and would still serve completed: true.
  try {
    const { revalidateTag, revalidatePath } = (await import(
      "next/cache"
    )) as unknown as {
      revalidateTag: (
        tag: string,
        profile?: "max" | "default" | { expire?: number },
      ) => void;
      revalidatePath: (path: string, type?: "page" | "layout") => void;
    };
    revalidateTag(`onboarding-status-${userId}`, { expire: 0 });
    revalidateTag(`captain-display-${userId}`, { expire: 0 });
    revalidateTag(`captain-profile-${userId}`, { expire: 0 });
    revalidatePath("/(captain)", "layout");
    revalidatePath("/bridge", "page");
    revalidatePath("/onboarding", "page");
  } catch {
    // Cache bust is best-effort outside Next request contexts.
  }
}

/**
 * Force-show Overview Einrichten only (setup checklist).
 * Sets `ops_force_setup` last step and clears completion. Layout **skips**
 * the preference wizard while force-setup is set. Prefer
 * {@link resetOpsTenantPreferenceWizard} for full day-0 questions.
 * Does not wipe tenant data.
 */
export async function forceOpsTenantEinrichten(
  householdId: string,
): Promise<OpsOnboardingReopenResult> {
  const row = await loadHouseholdOwnerOnboarding(householdId);

  const previousCompletedAt = row.onboardingCompletedAt?.toISOString() ?? null;
  const previousLastStep = row.onboardingLastStep ?? null;
  const alreadyOpen = previousCompletedAt === null;
  const now = new Date();

  await withServiceDb(async (db) => {
    if (row.profileId) {
      await db
        .update(profiles)
        .set({
          onboardingCompletedAt: null,
          onboardingLastStep: OPS_FORCE_SETUP_STEP,
          updatedAt: now,
        })
        .where(eq(profiles.id, row.ownerUserId));
    } else {
      await db.insert(profiles).values({
        id: row.ownerUserId,
        onboardingCompletedAt: null,
        onboardingLastStep: OPS_FORCE_SETUP_STEP,
        updatedAt: now,
      });
    }
  });

  await bustOnboardingStatusCache(row.ownerUserId);

  return {
    householdId: row.householdId,
    ownerUserId: row.ownerUserId,
    ownerEmail: row.ownerEmail,
    alreadyOpen,
    previousCompletedAt,
    previousLastStep,
  };
}

/**
 * @deprecated Prefer {@link forceOpsTenantEinrichten} (name was confusing —
 * “reopen onboarding” sounded like the preference wizard).
 */
export async function reopenOpsTenantOnboarding(
  householdId: string,
): Promise<OpsOnboardingReopenResult> {
  return forceOpsTenantEinrichten(householdId);
}

/**
 * Re-open the multi-step preference wizard (`/onboarding`) for the household
 * owner. Clears `onboarding_completed_at` and any `ops_force_setup` last step
 * so captain layout gates to preferences again. Does not wipe tenant data.
 */
export async function resetOpsTenantPreferenceWizard(
  householdId: string,
): Promise<OpsPreferenceWizardResetResult> {
  if (!isPreferenceWizardEnabled()) {
    throw new OpsOnboardingReopenError(
      "WIZARD_PARKED",
      "Preference wizard is parked. Use Reopen setup checklist instead so currency and timezone are not overwritten.",
    );
  }
  const row = await loadHouseholdOwnerOnboarding(householdId);

  const previousCompletedAt = row.onboardingCompletedAt?.toISOString() ?? null;
  const previousLastStep = row.onboardingLastStep ?? null;
  const alreadyRequired = isPreferenceWizardAlreadyRequired({
    previousCompletedAt,
    previousLastStep,
  });
  const now = new Date();

  await withServiceDb(async (db) => {
    if (row.profileId) {
      await db
        .update(profiles)
        .set({
          onboardingCompletedAt: null,
          onboardingLastStep: null,
          updatedAt: now,
        })
        .where(eq(profiles.id, row.ownerUserId));
    } else {
      await db.insert(profiles).values({
        id: row.ownerUserId,
        onboardingCompletedAt: null,
        onboardingLastStep: null,
        updatedAt: now,
      });
    }
  });

  await bustOnboardingStatusCache(row.ownerUserId);

  return {
    householdId: row.householdId,
    ownerUserId: row.ownerUserId,
    ownerEmail: row.ownerEmail,
    alreadyRequired,
    previousCompletedAt,
    previousLastStep,
  };
}

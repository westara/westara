import "server-only";

import { eq } from "drizzle-orm";

import { withUserDb } from "@/lib/db";
import { profiles } from "@/lib/db/auth-schema";
import {
  ONBOARDING_STEPS,
  type OnboardingStep,
} from "@/lib/onboarding/onboarding-shared";

function stepIndex(step: OnboardingStep): number {
  return ONBOARDING_STEPS.indexOf(step);
}

function shouldAdvanceOnboardingStep(
  current: string | null | undefined,
  next: OnboardingStep,
): boolean {
  if (!current) return true;
  const currentIndex = ONBOARDING_STEPS.indexOf(current as OnboardingStep);
  if (currentIndex < 0) return true;
  return stepIndex(next) > currentIndex;
}

/** Persist the last completed onboarding wizard step for ops support context. */
export async function persistOnboardingStep(
  userId: string,
  step: OnboardingStep,
): Promise<void> {
  await withUserDb(userId, async (db) => {
    const [profile] = await db
      .select({ onboardingLastStep: profiles.onboardingLastStep })
      .from(profiles)
      .where(eq(profiles.id, userId))
      .limit(1);

    if (!shouldAdvanceOnboardingStep(profile?.onboardingLastStep, step)) {
      return;
    }

    const now = new Date();
    await db
      .update(profiles)
      .set({ onboardingLastStep: step, updatedAt: now })
      .where(eq(profiles.id, userId));
  });
}

import "server-only";

import { eq } from "drizzle-orm";
import { cache } from "react";

import {
  DEFAULT_CAPTAIN_FOCUS,
  normalizeCaptainFocus,
} from "@/lib/captain/core/captain-focus-shared";
import {
  defaultHouseholdNameFromEmail,
  resolveHouseholdNameOnComplete,
} from "@/lib/captain/core/household-name-shared";
import { updateCaptainProfile } from "@/lib/captain/profile";
import { ensureCaptainProfileShell } from "@/lib/captain/profile/ensure-captain-profile";
import { givenDisplayName } from "@/lib/captain/profile/placeholder-name-shared";
import {
  getUserLocale,
  setAiAutoInsightsOff,
  setCaptainFocus,
} from "@/lib/captain/profile/user-settings";
import { withUserDb } from "@/lib/db";
import { profiles, users } from "@/lib/db/auth-schema";
import { isSaaS, isSovereign } from "@/lib/deployment/mode";
import { userHasFeature } from "@/lib/entitlements/access";
import {
  ensurePersonalHousehold,
  ensurePersonalHouseholdNamed,
  getHouseholdForDataScope,
  getPrimaryHouseholdForUser,
} from "@/lib/entitlements/household";
import { createHouseholdInvite } from "@/lib/household/invites";
import { logger } from "@/lib/logger";
import { logOnboardingAnalytics } from "@/lib/onboarding/onboarding-analytics";
import { resolveOnboardingHandoffRedirect } from "@/lib/onboarding/onboarding-handoff-shared";
import { coercePortfolioChoice } from "@/lib/onboarding/onboarding-intent-shared";
import { resolveOnboardingPartnerInvite } from "@/lib/onboarding/onboarding-invite-shared";
import {
  type OnboardingCompleteInput,
  shouldApplyOnboardingCompletion,
} from "@/lib/onboarding/onboarding-shared";
import {
  applyOnboardingSeedPlan,
  buildOnboardingSeedPlanForUser,
} from "@/lib/onboarding/starter-accounts";
import { OPS_FORCE_SETUP_STEP } from "@/lib/ops/tenant-onboarding-reopen-shared";

export { OPS_FORCE_SETUP_STEP };

export type OnboardingStatus = {
  completed: boolean;
  completedAt: string | null;
  /**
   * True when SaaS/sovereign and preferences are still incomplete.
   * Wizard on: layout redirects to /onboarding. Wizard parked: Einrichten,
   * then the browser finish stamps completion.
   * Overview Einrichten remains day-0 data setup after preferences.
   */
  requiresOnboarding: boolean;
};

/**
 * Safe status when status cannot be read (Neon blip / cache error).
 * Fail closed for gated deployment modes so new captains cannot skip onboarding.
 */
export function unknownOnboardingStatus(): OnboardingStatus {
  const gated = isSaaS() || isSovereign();
  return {
    completed: false,
    completedAt: null,
    requiresOnboarding: gated,
  };
}

/**
 * Onboarding gate status for layout / pages.
 *
 * Per-request React `cache` only. Not `unstable_cache`: a 60s stale
 * `completed: true` after Ops reset (or first-run register) skips `/onboarding`
 * and leaves captains on Overview. Layout reads this twice (day-0, then the
 * gate); the cache collapses those to one profile row inside the same request.
 */
async function _getOnboardingStatusImpl(
  userId: string,
): Promise<OnboardingStatus> {
  const row = await withUserDb(userId, async (db) => {
    const [profile] = await db
      .select({
        onboardingCompletedAt: profiles.onboardingCompletedAt,
        onboardingLastStep: profiles.onboardingLastStep,
      })
      .from(profiles)
      .where(eq(profiles.id, userId))
      .limit(1);
    return profile ?? null;
  });

  const completed = Boolean(row?.onboardingCompletedAt);
  // Ops "reopen setup" clears completion so metrics show incomplete, but
  // lands on Overview Einrichten — not the preference wizard again.
  const opsForceEinrichten = row?.onboardingLastStep === OPS_FORCE_SETUP_STEP;
  return {
    completed,
    completedAt: row?.onboardingCompletedAt?.toISOString() ?? null,
    requiresOnboarding:
      !completed && !opsForceEinrichten && (isSaaS() || isSovereign()),
  };
}

const readCachedOnboardingStatus = cache(_getOnboardingStatusImpl);

export async function getOnboardingStatus(
  userId: string,
): Promise<OnboardingStatus> {
  try {
    return await readCachedOnboardingStatus(userId);
  } catch (error) {
    console.error("[onboarding] status", error);
    return unknownOnboardingStatus();
  }
}

async function readOnboardingUserEmail(userId: string): Promise<string | null> {
  try {
    return await withUserDb(userId, async (db) => {
      const [row] = await db
        .select({ email: users.email })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      return row?.email ?? null;
    });
  } catch (error) {
    logger.error("onboarding.email_lookup_failed", {
      userId,
      message: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

/**
 * "No AI" in onboarding is an explicit choice: automatic insights go off.
 * One retry for a transient blip. If it still fails the error propagates, so
 * completion is not stamped and the captain sees the existing error and
 * retries (the write is idempotent). Never swallow it: a lost opt-out would
 * leave automatic AI on for someone who said no.
 */
async function applyAssistantChoice(
  userId: string,
  assistant: OnboardingCompleteInput["assistant"],
): Promise<void> {
  if (assistant !== "none") return;
  try {
    await setAiAutoInsightsOff(userId, true);
  } catch (firstError) {
    logger.warn("onboarding.ai_insights_off_retry", {
      userId,
      message:
        firstError instanceof Error ? firstError.message : String(firstError),
    });
    try {
      await setAiAutoInsightsOff(userId, true);
    } catch (error) {
      logger.error("onboarding.ai_insights_off_failed", {
        userId,
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  }
}

export async function completeOnboarding(
  userId: string,
  input: OnboardingCompleteInput,
): Promise<{ redirectTo: string }> {
  // Guarantee profile + settings shells before any write path (FK-safe).
  // CaptainAccountGoneError propagates to the API as 401.
  await ensureCaptainProfileShell(userId, {
    displayName: input.profile.displayName,
  });
  await applyAssistantChoice(userId, input.assistant);

  const status = await getOnboardingStatus(userId);
  if (!shouldApplyOnboardingCompletion(status.completed)) {
    // Already complete: only rename when an explicit householdName is sent.
    // Never overwrite a stored name with the locale default.
    const typedName = input.householdName?.trim();
    if (typedName) {
      await ensurePersonalHouseholdNamed(userId, typedName);
    } else {
      await ensurePersonalHousehold(userId);
    }
    // Same normalize/coerce as first-complete so re-POST CTAs match launch.
    const alreadyFocus = normalizeCaptainFocus(
      input.captainFocus ?? DEFAULT_CAPTAIN_FOCUS,
    );
    const alreadyChoice = coercePortfolioChoice(input.portfolioChoice);
    // Re-complete / Ops reopen: fill missing catalog slots for the current
    // Ops policy only. Off is a no-op. Never deletes existing shells.
    try {
      const locale = await getUserLocale(userId);
      const seedPlan = await buildOnboardingSeedPlanForUser({
        captainFocus: alreadyFocus,
        portfolioChoice: alreadyChoice,
        baseCurrency: input.profile.baseCurrency,
        locale,
      });
      await applyOnboardingSeedPlan(userId, seedPlan);
    } catch (error) {
      logger.info("onboarding.starter_shells_backfill_skipped", {
        userId,
        message: error instanceof Error ? error.message : String(error),
      });
    }
    return {
      redirectTo: resolveOnboardingHandoffRedirect({
        captainFocus: alreadyFocus,
        portfolioChoice: alreadyChoice,
        exploreFirst: input.analytics?.exploreFirst,
      }),
    };
  }

  await updateCaptainProfile(userId, {
    // "No name yet" says nothing new. A name given meanwhile must stay.
    displayName: givenDisplayName(input.profile.displayName) || undefined,
    baseCurrency: input.profile.baseCurrency,
    timezone: input.profile.timezone,
  });

  const locale = await getUserLocale(userId);
  const existingHousehold = await getPrimaryHouseholdForUser(userId).catch(
    (error) => {
      logger.error("onboarding.household_lookup_failed", {
        userId,
        message: error instanceof Error ? error.message : String(error),
      });
      return null;
    },
  );
  const email = await readOnboardingUserEmail(userId);
  const householdName = resolveHouseholdNameOnComplete({
    householdName: input.householdName,
    existingName: existingHousehold?.name,
    ownsExisting: Boolean(
      existingHousehold &&
        existingHousehold.ownerId === userId &&
        existingHousehold.role === "owner",
    ),
    displayName: input.profile.displayName,
    locale,
    email,
  });
  if (householdName.applyName) {
    await ensurePersonalHouseholdNamed(userId, householdName.applyName);
  } else {
    await ensurePersonalHousehold(userId);
  }

  let seatedAsInvitee = false;
  let scopeKnown = false;
  try {
    const scope = await getHouseholdForDataScope(userId);
    seatedAsInvitee = Boolean(scope && scope.ownerId !== userId);
    scopeKnown = true;
  } catch (error) {
    logger.error("onboarding.invitee_scope_failed", {
      userId,
      message: error instanceof Error ? error.message : String(error),
    });
  }
  const canInvite =
    scopeKnown &&
    !seatedAsInvitee &&
    (await userHasFeature(userId, "household_invites").catch((error) => {
      logger.error("onboarding.invite_entitlement_failed", {
        userId,
        message: error instanceof Error ? error.message : String(error),
      });
      return false;
    }));
  const invite = resolveOnboardingPartnerInvite({
    partnerEmail: input.partnerEmail,
    canInvite,
    seatedAsInvitee: seatedAsInvitee || !scopeKnown,
  });
  const partnerEmail = invite.status === "ready" ? invite.email : undefined;
  if (invite.status === "plan_locked") {
    logger.info("onboarding.partner_invite_skipped", {
      userId,
      reason: "plan_locked",
    });
  } else if (partnerEmail) {
    const household = await getPrimaryHouseholdForUser(userId);
    if (household) {
      try {
        await createHouseholdInvite({
          actorUserId: userId,
          householdId: household.id,
          email: partnerEmail,
          role: "member",
        });
      } catch (error) {
        logger.warn("onboarding.partner_invite_failed", {
          userId,
          householdId: household.id,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    } else {
      logger.warn("onboarding.partner_invite_failed", {
        userId,
        message: "household_missing",
      });
    }
  }

  const captainFocus = normalizeCaptainFocus(
    input.captainFocus ?? DEFAULT_CAPTAIN_FOCUS,
  );
  await setCaptainFocus(userId, captainFocus);

  // Structural shells follow Ops policy (default off). Sample budget gone.
  const seedPlan = await buildOnboardingSeedPlanForUser({
    captainFocus,
    portfolioChoice: input.portfolioChoice,
    baseCurrency: input.profile.baseCurrency,
    locale,
  });
  const { portfolioChoice, intent } = seedPlan;

  await applyOnboardingSeedPlan(userId, seedPlan);

  if (input.analytics?.exploreFirst) {
    logOnboardingAnalytics("onboarding.skipped", {
      userId,
      intent,
      captainFocus,
      portfolioChoice,
      step: input.analytics.skippedAtStep,
      totalDurationMs: input.analytics.totalDurationMs,
      exploreFirst: true,
    });
  }

  logOnboardingAnalytics("onboarding.complete", {
    userId,
    intent,
    captainFocus,
    portfolioChoice,
    portfolioMode: portfolioChoice,
    hasPartner: Boolean(partnerEmail),
    totalDurationMs: input.analytics?.totalDurationMs,
    exploreFirst: input.analytics?.exploreFirst,
  });

  const now = new Date();
  await withUserDb(userId, async (db) => {
    await db
      .update(profiles)
      .set({
        onboardingCompletedAt: now,
        onboardingLastStep: "complete",
        updatedAt: now,
      })
      .where(eq(profiles.id, userId));
  });

  // Best-effort tag bust for residual consumers (display/profile caches).
  // Status is per-request React cache, not unstable_cache. A later read in
  // this same request still sees the pre-write row.
  try {
    const { revalidateTag } = (await import("next/cache")) as unknown as {
      revalidateTag: (
        tag: string,
        profile?: "max" | "default" | { expire?: number },
      ) => void;
    };
    revalidateTag(`onboarding-status-${userId}`, { expire: 0 });
    revalidateTag(`captain-display-${userId}`, { expire: 0 });
    revalidateTag(`captain-profile-${userId}`, { expire: 0 });
  } catch {
    // Cache bust is best-effort outside Next request contexts.
  }

  // Always Übersicht + Einrichten. Import vs manual is not a preference fork.
  return {
    redirectTo: resolveOnboardingHandoffRedirect({
      captainFocus,
      portfolioChoice,
      exploreFirst: input.analytics?.exploreFirst,
    }),
  };
}

export async function markOnboardingComplete(userId: string): Promise<void> {
  const now = new Date();
  await withUserDb(userId, async (db) => {
    await db
      .update(profiles)
      .set({
        onboardingCompletedAt: now,
        onboardingLastStep: "complete",
        updatedAt: now,
      })
      .where(eq(profiles.id, userId));
  });

  // Best-effort tag bust for residual consumers (display/profile caches).
  try {
    const { revalidateTag } = (await import("next/cache")) as unknown as {
      revalidateTag: (
        tag: string,
        profile?: "max" | "default" | { expire?: number },
      ) => void;
    };
    revalidateTag(`onboarding-status-${userId}`, { expire: 0 });
    revalidateTag(`captain-display-${userId}`, { expire: 0 });
    revalidateTag(`captain-profile-${userId}`, { expire: 0 });
  } catch {
    // Cache bust is best-effort outside Next request contexts.
  }
}

/**
 * First-run tenant shell after account creation (or first captain session).
 * Ensures a personal household named from the email local-part.
 *
 * Completing onboarding is **opt-in** via `markComplete` (legacy/test only).
 * Registration leaves captains incomplete. While the preference wizard is
 * parked, the browser finish stamps currency, timezone, and completion.
 * Layout must not re-stamp — that undoes Ops reopen / force setup.
 */
export async function ensureCaptainDay0Ready(
  userId: string,
  options?: {
    email?: string | null;
    displayName?: string | null;
    /** Registration only — never set true from captain layout. */
    markComplete?: boolean;
    /** Valid household invite signup: keep personal signup trial unconsumed. */
    skipSignupTrial?: boolean;
  },
): Promise<void> {
  let status: OnboardingStatus | null = null;
  try {
    status = await getOnboardingStatus(userId);
  } catch (error) {
    logger.error("day0.status_failed", {
      userId,
      message: error instanceof Error ? error.message : String(error),
    });
  }

  if (options?.markComplete) {
    try {
      if (!status?.completed) {
        await markOnboardingComplete(userId);
        status = {
          completed: true,
          completedAt: new Date().toISOString(),
          requiresOnboarding: false,
        };
      }
    } catch (error) {
      logger.error("day0.mark_onboarding_complete_failed", {
        userId,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }
  // Registration must NOT pass markComplete. The parked wizard finishes in
  // the browser so the timezone is known. Turning PREFERENCE_WIZARD_ENABLED
  // back on sends incomplete captains to /onboarding again.

  // Layout hot path: completed captains already have a household from register.
  // Still ensure when incomplete (new tenant, Ops reopen) or registration.
  if (status?.completed && !options?.markComplete) {
    return;
  }

  try {
    const householdName =
      defaultHouseholdNameFromEmail(options?.email) ||
      options?.displayName?.trim() ||
      "Household";
    await ensurePersonalHousehold(userId, householdName, {
      skipSignupTrial: options?.skipSignupTrial,
    });
  } catch (error) {
    logger.error("day0.ensure_household_failed", {
      userId,
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

/** True when Ops reopened setup for this owner (force-show Einrichten). */
export async function isOpsForceSetup(userId: string): Promise<boolean> {
  try {
    const row = await withUserDb(userId, async (db) => {
      const [profile] = await db
        .select({ onboardingLastStep: profiles.onboardingLastStep })
        .from(profiles)
        .where(eq(profiles.id, userId))
        .limit(1);
      return profile ?? null;
    });
    return row?.onboardingLastStep === OPS_FORCE_SETUP_STEP;
  } catch {
    return false;
  }
}

/**
 * Clear Ops force-setup after the captain dismisses / finishes Einrichten.
 * Restores completed timestamp so funnel metrics stay accurate.
 */
export async function clearOpsForceSetup(userId: string): Promise<void> {
  const forced = await isOpsForceSetup(userId);
  if (!forced) return;
  await markOnboardingComplete(userId);
}

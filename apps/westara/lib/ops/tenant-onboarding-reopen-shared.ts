/**
 * Pure helpers for Ops “reopen onboarding” — client-safe.
 */

/**
 * profiles.onboarding_last_step value set by Ops reopen.
 * Captain app force-shows Overview Einrichten while this is set.
 */
export const OPS_FORCE_SETUP_STEP = "ops_force_setup" as const;

export type OpsOnboardingReopenResult = {
  householdId: string;
  ownerUserId: string;
  ownerEmail: string;
  /** True when onboarding_completed_at was already null. */
  alreadyOpen: boolean;
  previousCompletedAt: string | null;
  previousLastStep: string | null;
};

/**
 * Result of Ops “reset preference wizard” — clears completion and force-setup
 * so the multi-step /onboarding gate runs again.
 */
export type OpsPreferenceWizardResetResult = {
  householdId: string;
  ownerUserId: string;
  ownerEmail: string;
  /**
   * True when the owner already required the preference wizard
   * (incomplete and not ops_force_setup).
   */
  alreadyRequired: boolean;
  previousCompletedAt: string | null;
  previousLastStep: string | null;
};

/**
 * Whether multi-step /onboarding is already required (gate open, not force-setup).
 * Mirrors `getOnboardingStatus` requiresOnboarding when completion is null and
 * last step is not ops_force_setup (deployment mode checked separately).
 */
export function isPreferenceWizardAlreadyRequired(input: {
  previousCompletedAt: string | null;
  previousLastStep: string | null;
}): boolean {
  return (
    input.previousCompletedAt === null &&
    input.previousLastStep !== OPS_FORCE_SETUP_STEP
  );
}

/**
 * Toast / API copy. Distinguishes reopen vs step reset vs no-op.
 * `alreadyOpen` means completion was already null; last-step may still have
 * been cleared. Force-setup keeps the preference wizard skipped; surface is
 * Overview Einrichten.
 */
export function buildOpsOnboardingReopenMessage(
  result: Pick<
    OpsOnboardingReopenResult,
    "alreadyOpen" | "ownerEmail" | "previousLastStep"
  >,
): string {
  if (!result.alreadyOpen) {
    return `Setup reopened for ${result.ownerEmail}. Owner will see Einrichten on Overview on next visit.`;
  }
  if (
    result.previousLastStep &&
    result.previousLastStep !== "ops_force_setup"
  ) {
    return `Setup force-open refreshed for ${result.ownerEmail} (was step “${result.previousLastStep}”).`;
  }
  return `Setup already force-open for ${result.ownerEmail} (Einrichten on Overview).`;
}

/**
 * Toast / API copy for preference-wizard reset (gated /onboarding).
 */
export function buildOpsPreferenceWizardResetMessage(
  result: Pick<
    OpsPreferenceWizardResetResult,
    "alreadyRequired" | "ownerEmail" | "previousLastStep"
  >,
): string {
  if (result.alreadyRequired) {
    return `Preference wizard already open for ${result.ownerEmail}. Owner hits /onboarding on next tenant visit.`;
  }
  if (result.previousLastStep === OPS_FORCE_SETUP_STEP) {
    return `Preference wizard reopened for ${result.ownerEmail} (was force-open Einrichten). Owner hits /onboarding on next tenant visit.`;
  }
  return `Preference wizard reopened for ${result.ownerEmail}. Owner hits /onboarding on next tenant visit.`;
}

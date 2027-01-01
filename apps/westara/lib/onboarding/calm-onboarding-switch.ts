import "server-only";

import { isSaaS } from "@/lib/deployment/mode";
import { isPreferenceWizardEnabled } from "@/lib/onboarding/preference-wizard-shared";
import { policyCalmOnboardingEnabled } from "@/lib/ops/platform-policy";
import { withPlatformPolicy } from "@/lib/ops/platform-runtime-settings";

/**
 * The Ops switch on `/ops/auth`: calm sign-up card and first screens. On by
 * default in the hosted app, and the default also holds when the settings
 * cannot be read. Self-hosted installs have no Ops pages and stay on the flow
 * they have.
 */
export async function isCalmOnboardingEnabled(): Promise<boolean> {
  try {
    return await withPlatformPolicy(() => policyCalmOnboardingEnabled());
  } catch {
    return isSaaS();
  }
}

/** True when an incomplete captain answers questions on `/onboarding` first. */
export async function opensOnboardingPage(): Promise<boolean> {
  return isPreferenceWizardEnabled() || (await isCalmOnboardingEnabled());
}

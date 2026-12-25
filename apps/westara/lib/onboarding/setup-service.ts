import "server-only";

import { getDeploymentMode } from "@/lib/deployment/mode";
import { resolveRegistrationEnabled } from "@/lib/deployment/registration";
import type { SetupStatus } from "@/lib/onboarding/setup-shared";

/**
 * Public status for StartOS health checks and the e2e helpers.
 * needsSetup is always false: there is no web first-boot. Self-hosted
 * installs create the first account with scripts/create-sovereign-admin.mjs,
 * and resolveRegistrationEnabled() is false in sovereign mode.
 */
export async function getSetupStatus(): Promise<SetupStatus> {
  return {
    mode: getDeploymentMode(),
    needsSetup: false,
    registrationEnabled: await resolveRegistrationEnabled(),
  };
}

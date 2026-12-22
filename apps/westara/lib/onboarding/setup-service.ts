import "server-only";

import { getDeploymentMode, isSovereign } from "@/lib/deployment/mode";
import { resolveRegistrationEnabled } from "@/lib/deployment/registration";
import { countUsers } from "@/lib/entitlements/household";
import type { SetupStatus } from "@/lib/onboarding/setup-shared";

export async function getSetupStatus(): Promise<SetupStatus> {
  const mode = getDeploymentMode();
  const [userCount, registrationEnabled] = await Promise.all([
    countUsers(),
    resolveRegistrationEnabled(),
  ]);
  return {
    mode,
    needsSetup: isSovereign() && userCount === 0,
    registrationEnabled,
  };
}

export async function sovereignSetupNeeded(): Promise<boolean> {
  if (!isSovereign()) return false;
  return (await countUsers()) === 0;
}

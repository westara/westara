import "server-only";

import { isSovereign } from "@/lib/deployment/mode";
import { policyRegistrationEnabled } from "@/lib/ops/platform-policy";
import { withPlatformPolicy } from "@/lib/ops/platform-runtime-settings";

/**
 * Unified registration gate for both deployment modes.
 * Explicit REGISTRATION_ENABLED / ALLOW_REGISTRATION env wins;
 * else Ops/DB `registrationEnabled`; else mode defaults.
 *
 * Sync: uses warm cache when present; cold falls back to env/mode
 * (see policyRegistrationEnabled). Prefer `resolveRegistrationEnabled`
 * on request paths so Ops DB is always consulted.
 *
 * Sovereign (self-hosted) installs have no public enrolment: always false,
 * whatever REGISTRATION_ENABLED or Ops say. Accounts come from the admin CLIs.
 */
export function isRegistrationEnabled(): boolean {
  if (isSovereign()) return false;
  return policyRegistrationEnabled();
}

/** Load platform runtime settings then resolve registration (Ops-aware). */
export async function resolveRegistrationEnabled(): Promise<boolean> {
  if (isSovereign()) return false;
  return withPlatformPolicy(() => policyRegistrationEnabled());
}

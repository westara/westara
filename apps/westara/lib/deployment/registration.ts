import "server-only";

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
 */
export function isRegistrationEnabled(): boolean {
  return policyRegistrationEnabled();
}

/** Load platform runtime settings then resolve registration (Ops-aware). */
export async function resolveRegistrationEnabled(): Promise<boolean> {
  return withPlatformPolicy(() => policyRegistrationEnabled());
}

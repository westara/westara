/**
 * Platform-managed Grok flag (pure helpers).
 *
 * For product status / key resolution on server request paths, prefer
 * `policyPlatformGrokEnabled()` after `ensurePlatformRuntimeSettingsLoaded()`.
 * This module stays free of `server-only` for pure tests and env-only reads.
 */

import { resolvePlatformGrokEnabled } from "@/lib/ops/platform-runtime-settings-shared";

/** Env-only (no DB). Useful in pure tests and edge. */
export function isPlatformGrokEnabledFromEnv(): boolean {
  return resolvePlatformGrokEnabled({
    envRaw: process.env.ENABLE_PLATFORM_GROK,
    dbValue: null,
  });
}

/**
 * Pure resolver: env hard-off + optional DB value passed by the caller.
 * Does **not** peek the platform-runtime cache (that is server-only).
 * Pass `dbOverride` from Ops/DB, or use `policyPlatformGrokEnabled()` on server.
 */
export function isPlatformGrokEnabled(dbOverride?: boolean | null): boolean {
  return resolvePlatformGrokEnabled({
    envRaw: process.env.ENABLE_PLATFORM_GROK,
    dbValue: dbOverride ?? null,
  });
}

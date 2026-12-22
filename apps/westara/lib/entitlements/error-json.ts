import "server-only";

import type { EntitlementError } from "@/lib/entitlements/access";
import type { EntitlementErrorPayload } from "@/lib/entitlements/error-payload-shared";

/** Structured entitlement error body for API routes — enables calm upgrade rescue in UI. */
export function entitlementErrorPayload(
  error: EntitlementError,
): EntitlementErrorPayload {
  return {
    error: error.message,
    code: error.code,
    ...(error.feature ? { feature: error.feature } : {}),
    ...(error.quota ? { quota: error.quota } : {}),
    ...(error.scope ? { scope: error.scope } : {}),
    ...(error.resetsAt ? { resetsAt: error.resetsAt } : {}),
  };
}

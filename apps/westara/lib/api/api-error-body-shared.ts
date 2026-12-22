/**
 * Client-safe API error envelope — always prefer `code` for branching,
 * `error` for display, `requestId` for support / log correlation.
 */

export type ApiErrorBody = {
  error: string;
  code?: string;
  requestId?: string;
  feature?: string;
  quota?: string;
  /** Present on RULE_DUPLICATE — open / adopt category against this rule. */
  existingRuleId?: string;
};

export function isApiErrorBody(value: unknown): value is ApiErrorBody {
  return (
    typeof value === "object" &&
    value != null &&
    "error" in value &&
    typeof (value as { error: unknown }).error === "string"
  );
}

export function parseApiErrorBody(value: unknown): ApiErrorBody | null {
  if (!isApiErrorBody(value)) return null;
  return {
    error: value.error,
    ...(typeof value.code === "string" ? { code: value.code } : {}),
    ...(typeof value.requestId === "string"
      ? { requestId: value.requestId }
      : {}),
    ...(typeof value.feature === "string" ? { feature: value.feature } : {}),
    ...(typeof value.quota === "string" ? { quota: value.quota } : {}),
    ...(typeof (value as { existingRuleId?: unknown }).existingRuleId ===
    "string"
      ? {
          existingRuleId: (value as { existingRuleId: string }).existingRuleId,
        }
      : {}),
  };
}

/** Safe message for unexpected failures (rate-limit passthrough). */
export function publicApiErrorMessage(
  err: unknown,
  fallback = "Something went wrong. Try again shortly.",
): string {
  if (err instanceof Error && err.message.startsWith("Rate limit")) {
    return err.message;
  }
  return fallback;
}

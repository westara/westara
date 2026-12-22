import "server-only";

import { DomainError, domainErrorCode } from "@/lib/api/domain-error-shared";
import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { shouldSentryMappedFailure } from "@/lib/api/mapped-route-error-shared";
import { mapWealthapiConnectError } from "@/lib/captain/wealthapi-connect/wealthapi-connect-error-shared";
import { EntitlementError } from "@/lib/entitlements/access";
import { mapHouseholdWriteError } from "@/lib/household/write-access";
import { logger } from "@/lib/logger";
import { isRateLimitExceededError } from "@/lib/rate-limit";

export function respondWealthapiConnectFailure(
  err: unknown,
  input: {
    requestId: string;
    userId?: string | null;
    route: string;
  },
) {
  const forbidden = mapHouseholdWriteError(err, input.requestId);
  if (forbidden) return forbidden;
  if (isRateLimitExceededError(err)) {
    return jsonApiError(
      { error: err.message, code: "RATE_LIMITED", requestId: input.requestId },
      429,
    );
  }
  if (err instanceof EntitlementError) {
    return mapApiError(err, {
      route: input.route,
      userId: input.userId,
      requestId: input.requestId,
      fallbackMessage: err.message,
    });
  }
  const raw =
    domainErrorCode(err) ?? (err instanceof Error ? err.message : "UNKNOWN");
  const mapped = mapWealthapiConnectError(raw);
  if (shouldSentryMappedFailure(mapped.status)) {
    return mapApiError(
      new DomainError(mapped.code, {
        message: mapped.error,
        httpStatus: mapped.status,
        cause: err instanceof Error ? err : undefined,
      }),
      {
        route: input.route,
        userId: input.userId,
        requestId: input.requestId,
        fallbackMessage: mapped.error,
        fallbackStatus: mapped.status,
      },
    );
  }
  logger.warn(`${input.route}.failed`, {
    code: mapped.code,
    status: mapped.status,
    requestId: input.requestId,
  });
  return jsonApiError(
    {
      error: mapped.error,
      code: mapped.code,
      requestId: input.requestId,
    },
    mapped.status,
  );
}

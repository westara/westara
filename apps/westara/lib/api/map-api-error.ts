import "server-only";

import { NextResponse } from "next/server";
import { z } from "zod";

import { publicApiErrorMessage } from "@/lib/api/api-error-body-shared";
import type { DomainErrorMapping } from "@/lib/api/domain-error-catalog-shared";
import { DomainError, domainErrorCode } from "@/lib/api/domain-error-shared";
import {
  createRequestId,
  REQUEST_ID_HEADER,
} from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { isProfileNotFoundError } from "@/lib/captain/profile/profile-not-found-shared";
import { EntitlementError } from "@/lib/entitlements/access";
import { entitlementHttpStatus } from "@/lib/entitlements/enforce";
import { entitlementErrorPayload } from "@/lib/entitlements/error-json";
import { mapHouseholdWriteError } from "@/lib/household/write-access";
import { logger } from "@/lib/logger";
import { reportException } from "@/lib/observability/report-exception";
import { isRateLimitExceededError } from "@/lib/rate-limit";

export type MapApiErrorOptions = {
  /** Route tag for logs, e.g. `budget.transactions.create`. */
  route: string;
  userId?: string | null;
  requestId?: string;
  /** Override log event name (default `${route}.failed`). */
  event?: string;
  /** Domain code → status + public message. */
  domainMessages?: Record<string, DomainErrorMapping>;
  fallbackMessage?: string;
  fallbackStatus?: number;
};

function withRequestIdHeaders(
  init: { status: number; headers?: HeadersInit },
  requestId: string,
): { status: number; headers: Headers } {
  const headers = new Headers(init.headers);
  headers.set(REQUEST_ID_HEADER, requestId);
  return { status: init.status, headers };
}

/** Attach request id header to an existing NextResponse. */
export function attachRequestId(
  response: NextResponse,
  requestId: string,
): NextResponse {
  response.headers.set(REQUEST_ID_HEADER, requestId);
  return response;
}

export function jsonApiError(
  body: {
    error: string;
    code?: string;
    requestId: string;
    feature?: string;
    quota?: string;
    existingRuleId?: string;
  },
  status: number,
): NextResponse {
  return NextResponse.json(
    body,
    withRequestIdHeaders({ status }, body.requestId),
  );
}

/**
 * Map unknown failures to a consistent JSON envelope + structured log on 5xx.
 * Handles Zod, DomainError, legacy CODE throws, household write, entitlements.
 */
export function mapApiError(
  err: unknown,
  options: MapApiErrorOptions,
): NextResponse {
  const requestId = options.requestId ?? createRequestId();
  const fallbackMessage =
    options.fallbackMessage ?? "Something went wrong. Try again shortly.";
  const fallbackStatus = options.fallbackStatus ?? 500;

  const forbidden = mapHouseholdWriteError(err, requestId);
  if (forbidden) {
    return forbidden;
  }

  if (err instanceof EntitlementError) {
    const payload = entitlementErrorPayload(err);
    return jsonApiError(
      {
        error: payload.error,
        code: payload.code,
        requestId,
        ...(payload.feature ? { feature: payload.feature } : {}),
        ...(payload.quota ? { quota: payload.quota } : {}),
      },
      entitlementHttpStatus(err),
    );
  }

  if (isRateLimitExceededError(err)) {
    return jsonApiError(
      {
        error: err.message,
        code: "RATE_LIMITED",
        requestId,
      },
      429,
    );
  }

  if (err instanceof z.ZodError) {
    return jsonApiError(
      {
        error: err.issues[0]?.message ?? "Invalid payload",
        code: "VALIDATION_ERROR",
        requestId,
      },
      400,
    );
  }

  const code = err instanceof DomainError ? err.code : domainErrorCode(err);

  if (code && options.domainMessages?.[code]) {
    const mapped = options.domainMessages[code];
    if (mapped.status >= 500) {
      const event = options.event ?? `${options.route}.failed`;
      logger.error(event, {
        requestId,
        userId: options.userId ?? undefined,
        route: options.route,
        code,
        message: mapped.message,
      });
      reportException(err, {
        requestId,
        route: options.route,
        userId: options.userId,
        tags: { code, event },
      });
    }
    const existingRuleId =
      err instanceof DomainError ? err.details?.existingRuleId : undefined;
    return jsonApiError(
      {
        error: mapped.message,
        code,
        requestId,
        ...(existingRuleId ? { existingRuleId } : {}),
      },
      mapped.status,
    );
  }

  // A missing users row is a dead session. Routes with an explicit catalog
  // entry (profile PATCH) already returned above.
  if (isProfileNotFoundError(err)) {
    return unauthorizedJson(requestId);
  }

  if (err instanceof DomainError) {
    const status = err.httpStatus;
    const isServer = status >= 500;
    if (isServer) {
      const event = options.event ?? `${options.route}.failed`;
      logger.error(event, {
        requestId,
        userId: options.userId ?? undefined,
        route: options.route,
        code: err.code,
        message: err.message,
      });
      reportException(err, {
        requestId,
        route: options.route,
        userId: options.userId,
        tags: { code: err.code, event },
      });
    }
    return jsonApiError(
      {
        error: isServer
          ? publicApiErrorMessage(err, fallbackMessage)
          : err.message || fallbackMessage,
        code: err.code,
        requestId,
        ...(err.details?.existingRuleId
          ? { existingRuleId: err.details.existingRuleId }
          : {}),
      },
      status,
    );
  }

  // Legacy string-code throws without catalog entry → 400 with code only if CODE-shaped
  if (code && options.domainMessages == null) {
    // no catalog: still avoid raw 500 for known-looking codes at 400
  }

  const event = options.event ?? `${options.route}.failed`;
  const status = fallbackStatus;
  if (status >= 500) {
    logger.error(event, {
      requestId,
      userId: options.userId ?? undefined,
      route: options.route,
      message: err instanceof Error ? err.message : "unknown",
      code: code ?? undefined,
    });
    reportException(err, {
      requestId,
      route: options.route,
      userId: options.userId,
      tags: {
        event,
        ...(code ? { code } : {}),
      },
    });
  }

  return jsonApiError(
    {
      error: publicApiErrorMessage(err, fallbackMessage),
      code: code ?? "INTERNAL",
      requestId,
    },
    status,
  );
}

/**
 * Transport helper for household invite/member routes.
 * Entitlement errors keep structured feature/quota payloads for upgrade UI.
 * Other known domain/access errors stay 4xx with requestId; unknown → mapApiError.
 */

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { EntitlementError } from "@/lib/entitlements/access";
import { mapHouseholdServiceError } from "@/lib/household/invites";
import { mapHouseholdMemberError } from "@/lib/household/member-actions";
import { reportException } from "@/lib/observability/report-exception";

export type HouseholdRouteErrorContext = {
  requestId: string;
  userId: string;
  route: string;
  fallbackMessage?: string;
};

export function mapHouseholdInviteRouteError(
  error: unknown,
  ctx: HouseholdRouteErrorContext,
) {
  // Full entitlement JSON (feature / quota) for plan-upgrade rescue UI.
  if (error instanceof EntitlementError) {
    return mapApiError(error, {
      route: ctx.route,
      userId: ctx.userId,
      requestId: ctx.requestId,
      fallbackMessage: ctx.fallbackMessage,
    });
  }

  const mapped = mapHouseholdServiceError(error);
  // Coded 5xx (invite email off or failed) keep their message and code.
  if (mapped.status >= 500 && !mapped.code) {
    return mapApiError(error, {
      route: ctx.route,
      userId: ctx.userId,
      requestId: ctx.requestId,
      fallbackMessage: ctx.fallbackMessage ?? mapped.message,
    });
  }
  // A failed send is an outage worth tracking; a missing provider is setup.
  if (mapped.code === "INVITE_EMAIL_FAILED") {
    const event = `${ctx.route}.failed`;
    reportException(error, {
      requestId: ctx.requestId,
      route: ctx.route,
      userId: ctx.userId,
      tags: { code: mapped.code, event },
    });
  }
  return jsonApiError(
    {
      error: mapped.message,
      ...(mapped.code ? { code: mapped.code } : {}),
      requestId: ctx.requestId,
    },
    mapped.status,
  );
}

export function mapHouseholdMemberRouteError(
  error: unknown,
  ctx: HouseholdRouteErrorContext,
) {
  if (error instanceof EntitlementError) {
    return mapApiError(error, {
      route: ctx.route,
      userId: ctx.userId,
      requestId: ctx.requestId,
      fallbackMessage: ctx.fallbackMessage,
    });
  }

  const mapped = mapHouseholdMemberError(error);
  if (mapped.status >= 500) {
    return mapApiError(error, {
      route: ctx.route,
      userId: ctx.userId,
      requestId: ctx.requestId,
      fallbackMessage: ctx.fallbackMessage ?? mapped.message,
    });
  }
  return jsonApiError(
    { error: mapped.message, requestId: ctx.requestId },
    mapped.status,
  );
}

/**
 * Transport helper for Bank AIS write routes.
 * Viewer forbid + entitlement + known AIS codes keep requestId; unknown 5xx → Sentry.
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { mapApiError } from "@/lib/api/map-api-error";
import { REQUEST_ID_HEADER } from "@/lib/api/request-id-shared";
import {
  isBankAisAvailabilityCode,
  mapBankAisError,
} from "@/lib/captain/bank-ais/bank-ais-error-map-shared";
import { EntitlementError } from "@/lib/entitlements/access";
import { mapHouseholdWriteError } from "@/lib/household/write-access";

export type BankAisRouteErrorContext = {
  requestId: string;
  userId: string;
  route: string;
};

export function mapBankAisRouteError(
  err: unknown,
  ctx: BankAisRouteErrorContext,
): NextResponse {
  const forbidden = mapHouseholdWriteError(err, ctx.requestId);
  if (forbidden) return forbidden;

  if (err instanceof z.ZodError || err instanceof EntitlementError) {
    return mapApiError(err, {
      route: ctx.route,
      userId: ctx.userId,
      requestId: ctx.requestId,
      fallbackMessage: "Bank connection request failed.",
    });
  }

  const mapped = mapBankAisError(err);
  const mappedCode =
    typeof mapped.body.code === "string" ? mapped.body.code : undefined;
  if (mapped.status >= 500 && !isBankAisAvailabilityCode(mappedCode)) {
    return mapApiError(err, {
      route: ctx.route,
      userId: ctx.userId,
      requestId: ctx.requestId,
      fallbackMessage: "Bank connection request failed.",
    });
  }

  return NextResponse.json(
    { ...mapped.body, requestId: ctx.requestId },
    {
      status: mapped.status,
      headers: { [REQUEST_ID_HEADER]: ctx.requestId },
    },
  );
}

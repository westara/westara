import { NextResponse } from "next/server";

import { jsonApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  type StartAggregationUpdateInput,
  startAggregationUpdateSchema,
} from "@/lib/captain/account-aggregation/account-aggregation-schemas-shared";
import { mapBankAisRouteError } from "@/lib/captain/bank-ais/bank-ais-route-errors";
import { startBankAisReauth } from "@/lib/captain/bank-ais/bank-ais-service";
import {
  bankAisConsentRefreshMissingScopes,
  parseBankAisReturnTo,
} from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";
import { resolveRequestLocale } from "@/lib/i18n/resolve-locale";
import { getClientIp } from "@/lib/request-ip";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

function appBaseUrl(request: Request): string {
  const env =
    process.env.AUTH_URL?.trim() ||
    process.env.NEXTAUTH_URL?.trim() ||
    process.env.VERCEL_URL?.trim();
  if (env) {
    if (env.startsWith("http")) return env.replace(/\/$/, "");
    return `https://${env.replace(/\/$/, "")}`;
  }
  return new URL(request.url).origin;
}

/**
 * POST — renew PSD2 consent on an existing vendor connection.
 */
export async function POST(request: Request, context: RouteContext) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const { id } = await context.params;
  if (!id) {
    return jsonApiError(
      { error: "Missing id", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  let body: StartAggregationUpdateInput = {};
  try {
    const json: unknown = await request.json();
    body = startAggregationUpdateSchema.parse(json ?? {});
  } catch {
    body = {};
  }

  try {
    await assertCanWriteCaptainData(userId);
    if (
      bankAisConsentRefreshMissingScopes({
        consentRefresh: body.consentRefresh,
        scope: body.scope,
        scopes: body.scopes,
      })
    ) {
      return jsonApiError(
        {
          error: "Choose an account type before signing in again.",
          code: "VALIDATION_ERROR",
          requestId,
        },
        400,
      );
    }
    const locale = await resolveRequestLocale();
    const redirectUrl = new URL(
      "/api/bank-ais/callback",
      `${appBaseUrl(request)}/`,
    ).toString();
    const result = await startBankAisReauth(userId, id, {
      redirectUrl,
      userLanguage: locale === "de" ? "DE" : "EN",
      returnTo: parseBankAisReturnTo(body.returnTo),
      connectScope: body.scope,
      connectScopes: body.scopes,
      consentRefresh: body.consentRefresh === true,
      customerIp: getClientIp(request.headers),
      userAgent: request.headers.get("user-agent"),
    });
    return NextResponse.json({
      ok: true,
      connectionId: result.connectionId,
      link: result.link,
      completed: result.completed,
      unavailable: result.unavailable === true,
      needsSignIn: result.needsSignIn === true,
      stillImporting: result.stillImporting === true,
      consentCannotAdd: result.consentCannotAdd === true,
      vendorUnavailable: result.vendorUnavailable === true,
      absentScopes: result.absentScopes ?? [],
    });
  } catch (err) {
    return mapBankAisRouteError(err, {
      requestId,
      userId,
      route: "bank_ais.connections.reauth",
    });
  }
}

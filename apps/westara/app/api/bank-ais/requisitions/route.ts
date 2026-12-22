import { NextResponse } from "next/server";
import { jsonApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { startAggregationSessionSchema } from "@/lib/captain/account-aggregation/account-aggregation-schemas-shared";
import { mapBankAisRouteError } from "@/lib/captain/bank-ais/bank-ais-route-errors";
import { startBankAisRequisition } from "@/lib/captain/bank-ais/bank-ais-service";
import { parseBankAisReturnTo } from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";
import { resolveRequestLocale } from "@/lib/i18n/resolve-locale";
import { getClientIp } from "@/lib/request-ip";

export const dynamic = "force-dynamic";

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

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return jsonApiError(
      { error: "Invalid JSON", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  try {
    await assertCanWriteCaptainData(userId);
    const body = startAggregationSessionSchema.parse(json);
    const base = appBaseUrl(request);
    const returnTo = parseBankAisReturnTo(body.returnTo);
    const locale = await resolveRequestLocale();
    // Query-free path; startBankAisRequisition stamps captain.ref on the URL.
    const redirectUrl = new URL(
      "/api/bank-ais/callback",
      `${base}/`,
    ).toString();

    const result = await startBankAisRequisition(userId, {
      institutionId: body.institutionId,
      institutionName: body.institutionName,
      institutionLogoUrl: body.institutionLogoUrl,
      redirectUrl,
      userLanguage: locale === "de" ? "DE" : "EN",
      accountId: body.accountId,
      returnTo,
      connectScope: body.scope,
      connectScopes: body.scopes,
      provider: body.provider,
      forceFreshImport: body.forceFreshImport,
      customerIp: getClientIp(request.headers),
      userAgent: request.headers.get("user-agent"),
    });

    return NextResponse.json(
      {
        ok: true,
        connectionId: result.connectionId,
        link: result.link,
        completed: result.completed ?? false,
        unavailable: result.unavailable === true,
        needsSignIn: result.needsSignIn === true,
        pendingRemove: result.pendingRemove === true,
        stillImporting: result.stillImporting === true,
        consentCannotAdd: result.consentCannotAdd === true,
        vendorUnavailable: result.vendorUnavailable === true,
      },
      { status: result.link ? 201 : 200 },
    );
  } catch (err) {
    return mapBankAisRouteError(err, {
      requestId,
      userId,
      route: "bank_ais.requisitions.create",
    });
  }
}

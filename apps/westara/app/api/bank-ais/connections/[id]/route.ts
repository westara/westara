import { NextResponse } from "next/server";
import { z } from "zod";

import { jsonApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { mapBankAisRouteError } from "@/lib/captain/bank-ais/bank-ais-route-errors";
import {
  linkBankAisToCaptainAccount,
  revokeBankAisVendorGroup,
} from "@/lib/captain/bank-ais/bank-ais-service";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

const patchSchema = z
  .object({
    accountId: z.string().uuid().nullable(),
  })
  .strict();

export async function PATCH(request: Request, context: RouteContext) {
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
    const body = patchSchema.parse(json);
    const connection = await linkBankAisToCaptainAccount(
      userId,
      id,
      body.accountId,
      personFilterFromRequestUrl(request.url),
    );
    return NextResponse.json({ ok: true, connection });
  } catch (err) {
    return mapBankAisRouteError(err, {
      requestId,
      userId,
      route: "bank_ais.connections.link",
    });
  }
}

export async function DELETE(request: Request, context: RouteContext) {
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

  try {
    await assertCanWriteCaptainData(userId);
    const result = await revokeBankAisVendorGroup(
      userId,
      id,
      personFilterFromRequestUrl(request.url),
    );
    return NextResponse.json({
      ok: true,
      vendorRevoked: result.vendorRevoked,
    });
  } catch (err) {
    return mapBankAisRouteError(err, {
      requestId,
      userId,
      route: "bank_ais.connections.revoke",
    });
  }
}

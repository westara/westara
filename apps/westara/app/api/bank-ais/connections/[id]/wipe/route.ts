import { NextResponse } from "next/server";
import { z } from "zod";

import { jsonApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { bankAisWipeConfirmMatches } from "@/lib/captain/bank-ais/bank-ais-disconnect-shared";
import { mapBankAisRouteError } from "@/lib/captain/bank-ais/bank-ais-route-errors";
import { listBankAisConnections } from "@/lib/captain/bank-ais/bank-ais-service";
import { bankAisDisplayBankName } from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import { wipeBankAisVendorGroupHistory } from "@/lib/captain/bank-ais/bank-ais-wipe";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

const bodySchema = z
  .object({
    confirm: z.string().min(1).max(200),
  })
  .strict();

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
    const body = bodySchema.parse(json);
    const person = personFilterFromRequestUrl(request.url);
    const listed = await listBankAisConnections(userId, person);
    const origin = listed.find((row) => row.id === id);
    if (!origin) throw new Error("CONNECTION_NOT_FOUND");
    const names = bankAisDisplayBankName(origin.institutionName);
    const expected = names.short || names.legal || origin.institutionName;
    if (!bankAisWipeConfirmMatches(body.confirm, expected)) {
      throw new Error("WIPE_CONFIRM_MISMATCH");
    }
    const result = await wipeBankAisVendorGroupHistory(userId, id, person);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return mapBankAisRouteError(err, {
      requestId,
      userId,
      route: "bank_ais.connections.wipe",
    });
  }
}

import { NextResponse } from "next/server";

import { CONTRACTS_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  deleteHouseholdContract,
  patchHouseholdContract,
  rejectHouseholdContract,
} from "@/lib/captain/contracts/contracts";
import {
  HOUSEHOLD_PERSON_QUERY,
  parseHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import {
  assertCanWriteCaptainData,
  mapHouseholdWriteError,
} from "@/lib/household/write-access";
import { householdContractPatchSchema } from "@/lib/validations/contracts";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  const { id } = await context.params;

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
    const body = householdContractPatchSchema.parse(json);
    const personFilter = parseHouseholdPersonFilter(
      new URL(request.url).searchParams.get(HOUSEHOLD_PERSON_QUERY),
    );
    const row =
      body.status === "rejected"
        ? await rejectHouseholdContract(userId, id, personFilter)
        : await patchHouseholdContract(userId, id, body, personFilter);
    return NextResponse.json({ ok: true, row });
  } catch (error) {
    const forbidden = mapHouseholdWriteError(error, requestId);
    if (forbidden) return forbidden;
    return mapApiError(error, {
      route: "contracts.patch",
      userId,
      requestId,
      domainMessages: CONTRACTS_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not update contract.",
    });
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  const { id } = await context.params;

  try {
    await assertCanWriteCaptainData(userId);
    const personFilter = parseHouseholdPersonFilter(
      new URL(request.url).searchParams.get(HOUSEHOLD_PERSON_QUERY),
    );
    await deleteHouseholdContract(userId, id, personFilter);
    return NextResponse.json({ ok: true });
  } catch (error) {
    const forbidden = mapHouseholdWriteError(error, requestId);
    if (forbidden) return forbidden;
    return mapApiError(error, {
      route: "contracts.delete",
      userId,
      requestId,
      domainMessages: CONTRACTS_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not delete contract.",
    });
  }
}

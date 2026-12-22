import { NextResponse } from "next/server";

import { CONTRACTS_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  createHouseholdContract,
  listHouseholdContracts,
} from "@/lib/captain/contracts/contracts";
import {
  HOUSEHOLD_PERSON_QUERY,
  parseHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import {
  assertCanWriteCaptainData,
  mapHouseholdWriteError,
} from "@/lib/household/write-access";
import { householdContractWriteSchema } from "@/lib/validations/contracts";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const personFilter = parseHouseholdPersonFilter(
    new URL(request.url).searchParams.get(HOUSEHOLD_PERSON_QUERY),
  );
  try {
    const rows = await listHouseholdContracts(userId, personFilter);
    return NextResponse.json({ ok: true, rows });
  } catch (error) {
    return mapApiError(error, {
      route: "contracts.list",
      userId,
      requestId,
      fallbackMessage: "Could not load contracts.",
    });
  }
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
    const body = householdContractWriteSchema.parse(json);
    const personFilter = parseHouseholdPersonFilter(
      new URL(request.url).searchParams.get(HOUSEHOLD_PERSON_QUERY),
    );
    const row = await createHouseholdContract(userId, body, personFilter);
    return NextResponse.json({ ok: true, row }, { status: 201 });
  } catch (error) {
    const forbidden = mapHouseholdWriteError(error, requestId);
    if (forbidden) return forbidden;
    return mapApiError(error, {
      route: "contracts.create",
      userId,
      requestId,
      domainMessages: CONTRACTS_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not create contract.",
    });
  }
}

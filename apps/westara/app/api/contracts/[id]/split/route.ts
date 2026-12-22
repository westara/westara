import { NextResponse } from "next/server";

import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { splitHouseholdContract } from "@/lib/captain/contracts/contracts";
import {
  HOUSEHOLD_PERSON_QUERY,
  parseHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import {
  assertCanWriteCaptainData,
  mapHouseholdWriteError,
} from "@/lib/household/write-access";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  const { id } = await context.params;

  try {
    await assertCanWriteCaptainData(userId);
    const personFilter = parseHouseholdPersonFilter(
      new URL(request.url).searchParams.get(HOUSEHOLD_PERSON_QUERY),
    );
    const row = await splitHouseholdContract(userId, id, personFilter);
    return NextResponse.json({ ok: true, row }, { status: 201 });
  } catch (error) {
    const forbidden = mapHouseholdWriteError(error, requestId);
    if (forbidden) return forbidden;
    return mapApiError(error, {
      route: "contracts.split",
      userId,
      requestId,
      fallbackMessage: "Could not split contract.",
    });
  }
}

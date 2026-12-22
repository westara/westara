import { NextResponse } from "next/server";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  attachMatchingBookingsToContract,
  markActualsAsContract,
  unmarkActualsContract,
} from "@/lib/captain/contracts/contracts";
import {
  HOUSEHOLD_PERSON_QUERY,
  parseHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import {
  assertCanWriteCaptainData,
  mapHouseholdWriteError,
} from "@/lib/household/write-access";
import { householdContractFromActualsSchema } from "@/lib/validations/contracts";

export const dynamic = "force-dynamic";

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
    const body = householdContractFromActualsSchema.parse(json);
    const personFilter = parseHouseholdPersonFilter(
      new URL(request.url).searchParams.get(HOUSEHOLD_PERSON_QUERY),
    );
    if (body.unmark) {
      await unmarkActualsContract(userId, body.transactionId, personFilter);
      return NextResponse.json({
        ok: true,
        row: null,
        matchingUnlinkedCount: 0,
      });
    }
    const marked = await markActualsAsContract(
      userId,
      body.transactionId,
      personFilter,
    );
    if (body.learnOnEdit) {
      const attached = await attachMatchingBookingsToContract(
        userId,
        marked.row.id,
        personFilter,
      );
      return NextResponse.json({
        ok: true,
        row: attached.row,
        matchingUnlinkedCount: 0,
        attached: attached.attached,
      });
    }
    return NextResponse.json({
      ok: true,
      row: marked.row,
      matchingUnlinkedCount: marked.matchingUnlinkedCount,
    });
  } catch (error) {
    const forbidden = mapHouseholdWriteError(error, requestId);
    if (forbidden) return forbidden;
    return mapApiError(error, {
      route: "contracts.from_actuals",
      userId,
      requestId,
      fallbackMessage: "Could not update contract flag.",
    });
  }
}

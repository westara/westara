import { NextResponse } from "next/server";

import { STATEMENT_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { DomainError } from "@/lib/api/domain-error-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { revalidateFleetBridgeCachesForActorAndOwner } from "@/lib/captain/fleet/invalidate-fleet-caches";
import {
  statementFundPatchSchema,
  statementIdSchema,
} from "@/lib/captain/statements/statement-input-shared";
import {
  deleteStatementFund,
  updateStatementFund,
} from "@/lib/captain/statements/statement-write";
import {
  HOUSEHOLD_PERSON_QUERY,
  parseHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

function personFrom(request: Request) {
  return parseHouseholdPersonFilter(
    new URL(request.url).searchParams.get(HOUSEHOLD_PERSON_QUERY),
  );
}

async function readRequestJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new DomainError("INVALID_JSON", { httpStatus: 400 });
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  try {
    const id = statementIdSchema.parse((await context.params).id);
    await assertCanWriteCaptainData(userId);
    const person = personFrom(request);
    await deleteStatementFund(userId, id, person);
    const owner = person.kind === "person" ? person.userId : userId;
    await revalidateFleetBridgeCachesForActorAndOwner(userId, owner);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return mapApiError(error, {
      route: "fleet.statements.fund.delete",
      userId,
      requestId,
      domainMessages: STATEMENT_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not remove the fund.",
    });
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  try {
    const id = statementIdSchema.parse((await context.params).id);
    const json = await readRequestJson(request);
    const body = statementFundPatchSchema.parse(json);
    await assertCanWriteCaptainData(userId);
    const person = personFrom(request);
    const result = await updateStatementFund(userId, id, body, person);
    const owner = person.kind === "person" ? person.userId : userId;
    await revalidateFleetBridgeCachesForActorAndOwner(userId, owner);
    return NextResponse.json({ ok: true, result });
  } catch (error) {
    return mapApiError(error, {
      route: "fleet.statements.fund.patch",
      userId,
      requestId,
      domainMessages: STATEMENT_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not update the fund.",
    });
  }
}

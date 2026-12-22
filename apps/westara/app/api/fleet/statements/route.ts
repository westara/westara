import { NextResponse } from "next/server";

import { STATEMENT_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { DomainError } from "@/lib/api/domain-error-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { revalidateFleetBridgeCachesForActorAndOwner } from "@/lib/captain/fleet/invalidate-fleet-caches";
import { statementCreateSchema } from "@/lib/captain/statements/statement-input-shared";
import {
  listStatementLines,
  listStatementSleeves,
} from "@/lib/captain/statements/statement-query";
import { createStatementEntry } from "@/lib/captain/statements/statement-write";
import {
  HOUSEHOLD_PERSON_QUERY,
  parseHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";

export const dynamic = "force-dynamic";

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

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  try {
    const person = personFrom(request);
    const sleeves = await listStatementSleeves(userId, person);
    const lines = await listStatementLines(userId, person, sleeves);
    return NextResponse.json({ ok: true, sleeves, lines });
  } catch (error) {
    return mapApiError(error, {
      route: "fleet.statements.list",
      userId,
      requestId,
      domainMessages: STATEMENT_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not load the report book.",
    });
  }
}

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  try {
    const json = await readRequestJson(request);
    const body = statementCreateSchema.parse(json);
    await assertCanWriteCaptainData(userId);
    const person = personFrom(request);
    const result = await createStatementEntry(userId, body, person);
    const owner = person.kind === "person" ? person.userId : userId;
    await revalidateFleetBridgeCachesForActorAndOwner(userId, owner);
    return NextResponse.json({ ok: true, result }, { status: 201 });
  } catch (error) {
    return mapApiError(error, {
      route: "fleet.statements.create",
      userId,
      requestId,
      domainMessages: STATEMENT_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not save the report line.",
    });
  }
}

import { NextResponse } from "next/server";

import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { getAskWestaraRecap } from "@/lib/captain/ai/ai-ask-recap";
import { parseAiPersonParam } from "@/lib/captain/ai/ai-scope-shared";
import { sovereignAiDisabledJson } from "@/lib/captain/ai/sovereign-ai-guard";
import { isSovereign } from "@/lib/deployment/mode";
import { HOUSEHOLD_PERSON_QUERY } from "@/lib/household/ledger-scope-shared";

export const dynamic = "force-dynamic";

/** GET /api/ai/recap — compute-first Ask Westara drivers. Transport only. */
export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  if (isSovereign()) return sovereignAiDisabledJson(requestId);

  try {
    const person = new URL(request.url).searchParams.get(
      HOUSEHOLD_PERSON_QUERY,
    );
    const recap = await getAskWestaraRecap(userId, parseAiPersonParam(person));
    return NextResponse.json({ ok: true, recap });
  } catch (error) {
    return mapApiError(error, {
      route: "ai.recap.get",
      userId,
      requestId,
      fallbackMessage: "Could not load recap.",
    });
  }
}

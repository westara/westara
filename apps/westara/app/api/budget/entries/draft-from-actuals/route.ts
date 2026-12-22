import { NextResponse } from "next/server";
import type { z } from "zod";

import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  applyBudgetDraftFromActualsPlan,
  getBudgetRows,
} from "@/lib/captain/budget";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";
import { budgetDraftApplySchema } from "@/lib/validations";

function formatApplySummary(created: number, updated: number): string {
  const parts: string[] = [];
  if (created > 0) parts.push(`${created} new`);
  if (updated > 0) parts.push(`${updated} updated`);
  return parts.length > 0 ? parts.join(", ") : "Draft applied";
}

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let body: z.infer<typeof budgetDraftApplySchema>;
  try {
    body = budgetDraftApplySchema.parse(await request.json());
  } catch (err) {
    return mapApiError(err, {
      route: "budget.entries.draft_from_actuals",
      userId,
      requestId,
      fallbackMessage: "Invalid payload",
    });
  }

  try {
    await assertCanWriteCaptainData(userId);
    const personFilter = personFilterFromRequestUrl(request.url);
    const { created, updated, skipped } = await applyBudgetDraftFromActualsPlan(
      userId,
      body.lines,
      personFilter,
    );
    const rows = await getBudgetRows(userId, personFilter);

    return NextResponse.json({
      ok: true,
      created,
      updated,
      skipped,
      summary: formatApplySummary(created, updated),
      rows,
    });
  } catch (error) {
    return mapApiError(error, {
      route: "budget.entries.draft_from_actuals",
      userId,
      requestId,
      fallbackMessage: "Could not apply draft to forecast.",
    });
  }
}

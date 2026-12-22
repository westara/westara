import { NextResponse } from "next/server";
import { z } from "zod";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { getLogbookPositionEventsAndCostBasis } from "@/lib/captain/reports/logbook-realized";
import {
  HOUSEHOLD_PERSON_QUERY,
  parseHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  accountId: z.string().uuid(),
  symbol: z.string().trim().min(1).max(32),
});

/**
 * Position event history + cost-basis method for realized P&L preview
 * in the trade sheet (matches logbook/report enrichment).
 */
export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const { searchParams } = new URL(request.url);
  const parsed = querySchema.safeParse({
    accountId: searchParams.get("accountId") ?? undefined,
    symbol: searchParams.get("symbol") ?? undefined,
  });
  if (!parsed.success) {
    return jsonApiError(
      { error: "Invalid query", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  const personFilter = parseHouseholdPersonFilter(
    searchParams.get(HOUSEHOLD_PERSON_QUERY),
  );

  try {
    const { events, costBasisMethod } =
      await getLogbookPositionEventsAndCostBasis(
        userId,
        parsed.data.accountId,
        parsed.data.symbol,
        personFilter,
      );
    return NextResponse.json({ events, costBasisMethod });
  } catch (error) {
    return mapApiError(error, {
      route: "logbook.position_events",
      userId,
      requestId,
      fallbackMessage: "Could not load position history.",
    });
  }
}

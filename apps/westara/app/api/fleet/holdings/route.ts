import { NextResponse } from "next/server";

import { jsonApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { getNetWorthFleetRows } from "@/lib/captain/budget/budget-cash-fx-networth";
import {
  calculatePortfolioSummary,
  fleetRowsToHoldingInputs,
} from "@/lib/captain/portfolio/calculations";
import { applyHoldingFx } from "@/lib/captain/portfolio/calculations-shared";
import { getCaptainProfile } from "@/lib/captain/profile";
import {
  HOUSEHOLD_PERSON_QUERY,
  parseHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  // Uncached holdings read — clients/E2E poll this after logbook/statement mutations;
  // getFleetPageData is short-cached and can lag revalidateTag under load.
  const personFilter = parseHouseholdPersonFilter(
    new URL(request.url).searchParams.get(HOUSEHOLD_PERSON_QUERY),
  );
  const [rawRows, profile] = await Promise.all([
    getNetWorthFleetRows(userId, personFilter),
    getCaptainProfile(userId),
  ]);
  const summary = await calculatePortfolioSummary(
    fleetRowsToHoldingInputs(rawRows),
    profile.baseCurrency,
  );
  const enrichedById = new Map(
    summary.enrichedHoldings.map((h) => [h.id ?? h.symbol, h]),
  );
  const rows = rawRows.map((row) => {
    const enriched = enrichedById.get(row.id) ?? enrichedById.get(row.symbol);
    return enriched ? applyHoldingFx(row, enriched) : row;
  });
  return NextResponse.json({ ok: true, rows });
}

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  return jsonApiError(
    {
      error:
        "Positions are derived from Activity. Log a trade or opening balance instead.",
      code: "HOLDINGS_DERIVED",
      requestId,
    },
    400,
  );
}

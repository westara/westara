import { NextResponse } from "next/server";

import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  backfillOrphanHoldingsToOpeningBalance,
  countCreditCardHoldingsNeedingRebuild,
} from "@/lib/captain/fleet/holdings-projection";
import { rebuildAllHoldingsAudited } from "@/lib/captain/fleet/holdings-reconcile";
import { revalidateFleetBridgeCachesForActorAndOwner } from "@/lib/captain/fleet/invalidate-fleet-caches";
import { resolveHouseholdLedgerScope } from "@/lib/household/ledger-scope";
import {
  HOUSEHOLD_PERSON_QUERY,
  parseHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import {
  assertCanWriteCaptainData,
  mapHouseholdWriteError,
} from "@/lib/household/write-access";
import { logger } from "@/lib/logger";

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let backfill = false;
  // Default dry-run: POST without body (or without dryRun:false) only counts.
  let dryRun = true;
  try {
    const json = (await request.json().catch(() => null)) as {
      backfill?: boolean;
      dryRun?: boolean;
    } | null;
    backfill = json?.backfill === true;
    // Explicit false required to rewrite holdings.
    dryRun = json?.dryRun !== false;
  } catch {
    backfill = false;
    dryRun = true;
  }

  try {
    const personFilter = parseHouseholdPersonFilter(
      new URL(request.url).searchParams.get(HOUSEHOLD_PERSON_QUERY),
    );

    // Count-only probe: no write permission required.
    if (dryRun) {
      const probe = await countCreditCardHoldingsNeedingRebuild(
        userId,
        personFilter,
      );
      logger.info("holdings.rebuild.dryRun", {
        userId,
        requestId,
        ...probe,
      });
      return NextResponse.json({
        ok: true,
        dryRun: true,
        ...probe,
      });
    }

    await assertCanWriteCaptainData(userId);

    const backfillResult = backfill
      ? await backfillOrphanHoldingsToOpeningBalance(userId, personFilter)
      : null;
    const rebuilt =
      backfillResult?.rebuilt ??
      (await rebuildAllHoldingsAudited(userId, "manual", personFilter));

    logger.info("holdings.rebuild.manual", {
      userId,
      requestId,
      backfill: Boolean(backfillResult),
      rebuilt,
    });

    const scope = await resolveHouseholdLedgerScope(userId, personFilter);
    await revalidateFleetBridgeCachesForActorAndOwner(
      userId,
      scope.writeUserId ?? userId,
    );

    return NextResponse.json({
      ok: true,
      backfill: backfillResult,
      rebuilt,
    });
  } catch (error) {
    const forbidden = mapHouseholdWriteError(error, requestId);
    if (forbidden) return forbidden;
    return mapApiError(error, {
      route: "fleet.rebuild",
      userId,
      requestId,
      event: "holdings.rebuild.failed",
      fallbackMessage: "Could not rebuild holdings from Activity.",
    });
  }
}

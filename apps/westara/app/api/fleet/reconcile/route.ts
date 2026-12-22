import { NextResponse } from "next/server";

import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  healHoldingsDrift,
  reconcileAllFleetUsers,
  scanHoldingsDrift,
} from "@/lib/captain/fleet/holdings-reconcile";
import { revalidateFleetBridgeCachesForActorAndOwner } from "@/lib/captain/fleet/invalidate-fleet-caches";
import { parseCronFanOutSearchParams } from "@/lib/cron/cron-fan-out-shared";
import { runCronJob } from "@/lib/cron/cron-run-handler";
import { isCronAuthorized } from "@/lib/cron-auth";
import { resolveHouseholdLedgerScope } from "@/lib/household/ledger-scope";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import {
  assertCanWriteCaptainData,
  mapHouseholdWriteError,
} from "@/lib/household/write-access";
import { logger } from "@/lib/logger";

export const maxDuration = 300;

async function runCronReconcile(request: Request, requestId: string) {
  try {
    const result = await runCronJob({
      cronPath: "/api/fleet/reconcile",
      handler: () => {
        const fanOut = parseCronFanOutSearchParams(
          new URL(request.url).searchParams,
        );
        return reconcileAllFleetUsers({
          shard: fanOut.shard,
          shards: fanOut.shards,
        });
      },
      metadata: (summary) => {
        logger.info("holdings.reconcile.cron", { ...summary, requestId });
        return {
          usersScanned: summary.usersScanned,
          mismatchesFound: summary.mismatchesFound,
          healed: summary.healed,
          usersFailed: summary.usersFailed,
          shard: summary.shard,
          shards: summary.shards,
          usersTotal: summary.usersTotal,
        };
      },
    });
    return NextResponse.json({ ok: true, mode: "cron", ...result });
  } catch (error) {
    return mapApiError(error, {
      route: "fleet.reconcile.cron",
      requestId,
      event: "holdings.reconcile.cron_failed",
      fallbackMessage: "Fleet reconcile failed.",
    });
  }
}

/** Nightly cron + manual reconcile for the signed-in captain. */
export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  if (isCronAuthorized(request)) {
    return runCronReconcile(request, requestId);
  }

  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  try {
    const scanned = await scanHoldingsDrift(
      userId,
      personFilterFromRequestUrl(request.url),
    );
    return NextResponse.json({ ok: true, mode: "scan", ...scanned });
  } catch (error) {
    return mapApiError(error, {
      route: "fleet.reconcile.scan",
      userId,
      requestId,
      event: "holdings.reconcile.scan_failed",
      fallbackMessage: "Could not scan holdings drift.",
    });
  }
}

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  if (isCronAuthorized(request)) {
    return runCronReconcile(request, requestId);
  }

  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  try {
    await assertCanWriteCaptainData(userId);
    const personFilter = personFilterFromRequestUrl(request.url);
    const result = await healHoldingsDrift(
      userId,
      { mode: "manual" },
      personFilter,
    );
    logger.info("holdings.heal.manual", {
      userId,
      requestId,
      healed: result.healed,
      remaining: result.remaining,
      mismatchCount: result.scanned.mismatchCount,
    });
    const scope = await resolveHouseholdLedgerScope(userId, personFilter);
    await revalidateFleetBridgeCachesForActorAndOwner(
      userId,
      scope.writeUserId ?? userId,
    );
    return NextResponse.json({ ok: true, mode: "heal", ...result });
  } catch (error) {
    const forbidden = mapHouseholdWriteError(error, requestId);
    if (forbidden) return forbidden;
    return mapApiError(error, {
      route: "fleet.reconcile.heal",
      userId,
      requestId,
      event: "holdings.heal.failed",
      fallbackMessage: "Could not heal holdings drift.",
    });
  }
}

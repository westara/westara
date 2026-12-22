import { NextResponse } from "next/server";

import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { computeMomentumForUser } from "@/lib/captain/radar/momentum-compute";
import { radarPreviewForbiddenResponse } from "@/lib/captain/radar/radar-preview-access";
import { runCronJob } from "@/lib/cron/cron-run-handler";
import { isCronAuthorized } from "@/lib/cron-auth";
import { listFleetUserIds } from "@/lib/db/cron-queries";
import { logger } from "@/lib/logger";
import { consumeUserRateLimit } from "@/lib/rate-limit";

export const maxDuration = 300;

/** Manual momentum recompute — Radar staff preview only. */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const forbidden = await radarPreviewForbiddenResponse(userId, requestId);
  if (forbidden) return forbidden;

  try {
    await consumeUserRateLimit(userId, "momentum_compute");
    const result = await computeMomentumForUser(userId, {
      maxHistorySeeds: 20,
    });
    logger.info("momentum.compute.manual", {
      userId,
      symbolsComputed: result.symbolsComputed,
      historySeeded: result.historySeeded,
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return mapApiError(err, {
      route: "momentum.compute",
      userId,
      requestId,
      fallbackMessage: "Momentum compute failed",
    });
  }
}

/** Cron: recompute momentum for all users with holdings. */
export async function GET(request: Request) {
  if (!isCronAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const results = await runCronJob({
      cronPath: "/api/momentum/compute",
      handler: async () => {
        const userIds = await listFleetUserIds();
        const rows = [];
        for (const userId of userIds) {
          rows.push(
            await computeMomentumForUser(userId, {
              skipHistorySeed: true,
              skipStockAv: true,
            }),
          );
        }
        return rows;
      },
      metadata: (rows) => {
        const symbolsComputed = rows.reduce(
          (sum, row) => sum + row.symbolsComputed,
          0,
        );
        logger.info("momentum.compute.cron", {
          fleets: rows.length,
          symbolsComputed,
        });
        return {
          fleets: rows.length,
          symbolsComputed,
        };
      },
    });

    return NextResponse.json({
      ok: true,
      fleets: results.length,
      results,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Momentum cron failed";
    logger.error("momentum.compute.cron_failed", { message });
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

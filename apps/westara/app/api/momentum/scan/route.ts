import { NextResponse } from "next/server";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { getRadarFleetScan } from "@/lib/captain/radar";
import { computeMomentumForUser } from "@/lib/captain/radar/momentum-compute";
import { radarPreviewForbiddenResponse } from "@/lib/captain/radar/radar-preview-access";
import { isRadarRowPending } from "@/lib/captain/radar/radar-shared";
import { consumeUserRateLimit } from "@/lib/rate-limit";

export const maxDuration = 300;

/** Scan the Fleet — recompute momentum then return ranked snapshot. Staff preview. */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const forbidden = await radarPreviewForbiddenResponse(userId, requestId);
  if (forbidden) return forbidden;

  try {
    await consumeUserRateLimit(userId, "momentum_scan");
    const compute = await computeMomentumForUser(userId, {
      maxHistorySeeds: 20,
    });
    const { rows, meta } = await getRadarFleetScan(userId);
    const scoredCount = rows.filter((r) => !isRadarRowPending(r)).length;

    const message = !meta.hasFleetData
      ? "No tradable holdings to scan. Log trades in Activity first."
      : compute.symbolsSkipped > 0
        ? `Scored ${compute.symbolsComputed} of ${compute.symbolsProcessed} — ${compute.symbolsSkipped} need more price history (re-run scan or check Price listing setup).`
        : `Fleet scanned — ${compute.symbolsComputed} positions scored.`;

    return NextResponse.json({
      ok: true,
      scannedAt: new Date().toISOString(),
      rowCount: rows.length,
      scoredCount,
      avgScore: meta.avgScore,
      hasFleetData: meta.hasFleetData,
      computed: compute.symbolsComputed,
      skipped: compute.symbolsSkipped,
      historySeeded: compute.historySeeded,
      message,
    });
  } catch (err) {
    const raw = err instanceof Error ? err.message : "Scan failed";
    if (raw === "polygon_rate_limit") {
      return jsonApiError(
        {
          error:
            "Polygon rate limit — Yahoo fallback used where possible. Re-run scan in a minute for remaining symbols.",
          code: "RATE_LIMITED",
          requestId,
        },
        429,
      );
    }
    return mapApiError(err, {
      route: "momentum.scan",
      userId,
      requestId,
      fallbackMessage: "Scan failed",
    });
  }
}

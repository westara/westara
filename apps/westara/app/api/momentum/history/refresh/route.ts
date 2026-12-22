import { NextResponse } from "next/server";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { seedPriceHistoryForSymbols } from "@/lib/captain/pricing/price-history-service";
import { resolvePricingCredentials } from "@/lib/captain/pricing/pricing-credentials";
import { buildMomentumSeedInstruments } from "@/lib/captain/radar/momentum-compute";
import { radarPreviewForbiddenResponse } from "@/lib/captain/radar/radar-preview-access";
import { consumeUserRateLimit } from "@/lib/rate-limit";

export const maxDuration = 300;

/** Backfill price_history for fleet + watchlist symbols — Radar staff preview. */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const forbidden = await radarPreviewForbiddenResponse(userId, requestId);
  if (forbidden) return forbidden;

  try {
    await consumeUserRateLimit(userId, "momentum_history_refresh");
    const instruments = await buildMomentumSeedInstruments(userId);
    const creds = await resolvePricingCredentials(userId);

    if (!instruments.length) {
      return NextResponse.json({
        ok: true,
        seeded: 0,
        skipped: 0,
        failed: 0,
        message: "No tradable symbols to refresh.",
      });
    }

    const result = await seedPriceHistoryForSymbols(instruments, {
      maxSeeds: 50,
      creds,
    });

    const message =
      result.seeded > 0
        ? `Refreshed history for ${result.seeded} symbol${result.seeded === 1 ? "" : "s"} — run Scan fleet to score momentum.`
        : result.skipped > 0
          ? "History already cached — run Scan fleet to update scores."
          : "Could not fetch history — check Price listing setup.";

    return NextResponse.json({
      ok: true,
      symbols: instruments.length,
      ...result,
      message,
    });
  } catch (err) {
    const raw = err instanceof Error ? err.message : "History refresh failed";
    if (raw === "polygon_rate_limit") {
      return jsonApiError(
        {
          error:
            "Polygon rate limit — Yahoo fallback used where possible. Try again in a minute.",
          code: "RATE_LIMITED",
          requestId,
        },
        429,
      );
    }
    return mapApiError(err, {
      route: "momentum.history.refresh",
      userId,
      requestId,
      fallbackMessage: "History refresh failed",
    });
  }
}

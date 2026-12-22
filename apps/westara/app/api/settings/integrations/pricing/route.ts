import { NextResponse } from "next/server";
import { z } from "zod";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { getPricingIntegrationStatus } from "@/lib/captain/integrations/pricing-integration";
import {
  isLikelyCoingeckoKey,
  isLikelyFinnhubKey,
  isLikelyPolygonKey,
} from "@/lib/captain/integrations/pricing-integration-shared";
import { pricingUserKeysAllowed } from "@/lib/captain/pricing/pricing-credentials";
import { patchPricingIntegrationSettings } from "@/lib/captain/profile/user-settings";

const patchSchema = z.object({
  polygonApiKey: z.string().nullable().optional(),
  finnhubApiKey: z.string().nullable().optional(),
  coingeckoApiKey: z.string().nullable().optional(),
});

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  try {
    const status = await getPricingIntegrationStatus(userId);
    return NextResponse.json({ ok: true, status });
  } catch (error) {
    return mapApiError(error, {
      route: "settings.integrations.pricing.get",
      userId,
      requestId,
      fallbackMessage: "Could not load market data settings.",
    });
  }
}

export async function PATCH(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  if (!pricingUserKeysAllowed()) {
    return jsonApiError(
      {
        error:
          "Market data is managed by Captain for all households. Quote API keys are configured by the platform operator — not in Integrations.",
        code: "PLATFORM_MANAGED",
        requestId,
      },
      403,
    );
  }

  let body: z.infer<typeof patchSchema>;
  try {
    body = patchSchema.parse(await request.json());
  } catch {
    return jsonApiError(
      { error: "Invalid body", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  const polygon =
    body.polygonApiKey !== undefined
      ? body.polygonApiKey?.trim() || null
      : undefined;
  const finnhub =
    body.finnhubApiKey !== undefined
      ? body.finnhubApiKey?.trim() || null
      : undefined;
  const coingecko =
    body.coingeckoApiKey !== undefined
      ? body.coingeckoApiKey?.trim() || null
      : undefined;

  if (polygon && !isLikelyPolygonKey(polygon)) {
    return jsonApiError(
      {
        error: "Invalid Polygon API key",
        code: "VALIDATION_ERROR",
        requestId,
      },
      400,
    );
  }
  if (finnhub && !isLikelyFinnhubKey(finnhub)) {
    return jsonApiError(
      {
        error: "Invalid Finnhub API key",
        code: "VALIDATION_ERROR",
        requestId,
      },
      400,
    );
  }
  if (coingecko && !isLikelyCoingeckoKey(coingecko)) {
    return jsonApiError(
      {
        error: "Invalid CoinGecko API key",
        code: "VALIDATION_ERROR",
        requestId,
      },
      400,
    );
  }

  try {
    await patchPricingIntegrationSettings(userId, {
      ...(polygon !== undefined ? { polygonApiKey: polygon } : {}),
      ...(finnhub !== undefined ? { finnhubApiKey: finnhub } : {}),
      ...(coingecko !== undefined ? { coingeckoApiKey: coingecko } : {}),
    });

    const status = await getPricingIntegrationStatus(userId);
    return NextResponse.json({ ok: true, status });
  } catch (error) {
    return mapApiError(error, {
      route: "settings.integrations.pricing.patch",
      userId,
      requestId,
      fallbackMessage: "Could not update market data settings.",
    });
  }
}

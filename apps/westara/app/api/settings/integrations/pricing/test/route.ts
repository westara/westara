import { NextResponse } from "next/server";

import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  fetchSampleQuotes,
  getPricingIntegrationStatus,
} from "@/lib/captain/integrations/pricing-integration";
import type { PricingTestResult } from "@/lib/captain/integrations/pricing-integration-shared";
import { resolvePricingCredentials } from "@/lib/captain/pricing/pricing-credentials";
import { consumeUserRateLimit } from "@/lib/rate-limit";

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  try {
    await consumeUserRateLimit(userId, "pricing_test");

    const started = Date.now();
    const creds = await resolvePricingCredentials(userId);
    const errors: string[] = [];

    let quotes = await fetchSampleQuotes(creds);
    if (!quotes.length) {
      errors.push("No live quotes returned — check API keys and rate limits");
    }

    const status = await getPricingIntegrationStatus(userId);
    quotes = status.sampleQuotes.length ? status.sampleQuotes : quotes;

    const result: PricingTestResult = {
      ok: quotes.length > 0,
      testedAt: new Date().toISOString(),
      quotes,
      errors,
      latencyMs: Date.now() - started,
    };

    return NextResponse.json({ ok: result.ok, result, status });
  } catch (error) {
    return mapApiError(error, {
      route: "settings.integrations.pricing.test",
      userId,
      requestId,
      fallbackMessage: "Could not test market data providers.",
    });
  }
}

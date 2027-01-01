import { NextResponse } from "next/server";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { logOnboardingAnalytics } from "@/lib/onboarding/onboarding-analytics";
import { persistOnboardingStep } from "@/lib/onboarding/onboarding-step-persistence";
import { onboardingFunnelAnalyticsSchema } from "@/lib/validations/onboarding";

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonApiError(
      { error: "Invalid JSON", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  const parsed = onboardingFunnelAnalyticsSchema.safeParse(body);
  if (!parsed.success) {
    const message =
      parsed.error.issues[0]?.message ?? "Invalid analytics payload";
    return jsonApiError(
      {
        error:
          process.env.NODE_ENV === "development"
            ? message
            : "Invalid analytics payload",
        code: "VALIDATION_ERROR",
        requestId,
      },
      400,
    );
  }

  const payload = parsed.data;

  try {
    if (payload.event === "onboarding.step_completed") {
      logOnboardingAnalytics("onboarding.step_completed", {
        userId,
        step: payload.step,
        captainFocus: payload.captainFocus,
        portfolioChoice: payload.portfolioChoice,
        portfolioMode: payload.portfolioChoice,
        durationMs: payload.durationMs,
      });
      if (payload.step !== "assistant") {
        await persistOnboardingStep(userId, payload.step);
      }
    } else {
      logOnboardingAnalytics("onboarding.abandoned", {
        userId,
        step: payload.step,
        captainFocus: payload.captainFocus,
        portfolioChoice: payload.portfolioChoice,
        portfolioMode: payload.portfolioChoice,
        totalDurationMs: payload.totalDurationMs,
      });
    }
  } catch (error) {
    return mapApiError(error, {
      route: "onboarding.analytics",
      userId,
      requestId,
      fallbackMessage: "Failed to record analytics",
    });
  }

  return NextResponse.json({ ok: true });
}

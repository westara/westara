import { NextResponse } from "next/server";
import type { z } from "zod";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { CaptainAccountGoneError } from "@/lib/captain/profile/ensure-captain-profile";
import { completeOnboarding } from "@/lib/onboarding/onboarding-service";
import { onboardingCompleteSchema } from "@/lib/validations/onboarding";

type OnboardingCompleteInput = z.infer<typeof onboardingCompleteSchema>;

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let body: OnboardingCompleteInput;
  try {
    body = onboardingCompleteSchema.parse(await request.json());
  } catch {
    return jsonApiError(
      {
        error: "Invalid onboarding data",
        code: "VALIDATION_ERROR",
        requestId,
      },
      400,
    );
  }

  try {
    const result = await completeOnboarding(userId, body);
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    if (error instanceof CaptainAccountGoneError) {
      return unauthorizedJson(requestId);
    }
    return mapApiError(error, {
      route: "onboarding.complete",
      userId,
      requestId,
      fallbackMessage: "Onboarding could not be completed. Please try again.",
    });
  }
}

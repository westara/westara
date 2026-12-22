import { NextResponse } from "next/server";

import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { getOnboardingStatus } from "@/lib/onboarding/onboarding-service";

export async function GET() {
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson();

  const status = await getOnboardingStatus(userId);
  return NextResponse.json({ ok: true, ...status });
}

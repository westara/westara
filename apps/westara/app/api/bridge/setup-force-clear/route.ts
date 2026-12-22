import { NextResponse } from "next/server";

import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { logger } from "@/lib/logger";
import { clearOpsForceSetup } from "@/lib/onboarding/onboarding-service";

/**
 * Clear Ops force-setup after the captain dismisses Overview Einrichten.
 */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  try {
    await clearOpsForceSetup(userId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    logger.error("bridge.setup_force_clear_failed", {
      userId,
      requestId,
      message: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json(
      { error: "Could not clear setup force", requestId },
      { status: 500 },
    );
  }
}

import { NextResponse } from "next/server";

import { jsonError, unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { resolveContractWindowForUser } from "@/lib/billing/contract-window";
import { logger } from "@/lib/logger";
import { reportWarning } from "@/lib/observability/report-exception";

const CONTRACT_WINDOW_UNAVAILABLE_COPY =
  "Your withdrawal window can't be loaded right now. The cancellation and withdrawal links still work. Try again in a moment.";

/** Billing settings: withdrawal-window hint for the signed-in owner. */
export async function GET() {
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson();
  try {
    const window = await resolveContractWindowForUser(userId);
    return NextResponse.json({ ok: true, window });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.warn("billing.contract_window.unavailable", { error: message });
    reportWarning("billing.contract_window_unavailable", {
      route: "/api/billing/contract-window",
      userId,
      extras: { error: message },
    });
    return jsonError(CONTRACT_WINDOW_UNAVAILABLE_COPY, 503, {
      code: "CONTRACT_WINDOW_UNAVAILABLE",
    });
  }
}

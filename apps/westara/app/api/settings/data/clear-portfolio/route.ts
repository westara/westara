import { NextResponse } from "next/server";
import { jsonApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { publicApiErrorMessage } from "@/lib/api-error";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  clearCaptainPortfolioData,
  mapDataClearError,
} from "@/lib/captain/profile/data-reset";
import { consumeUserRateLimit } from "@/lib/rate-limit";
import { clearPortfolioSchema } from "@/lib/validations/profile-data-danger";

/** Wipe depot activity for the signed-in data owner; disconnects BTC watch. */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonApiError(
      { error: "Invalid JSON.", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  const parsed = clearPortfolioSchema.safeParse(body);
  if (!parsed.success) {
    return jsonApiError(
      {
        error: "Type CLEAR PORTFOLIO to confirm.",
        code: "VALIDATION_ERROR",
        requestId,
      },
      400,
    );
  }

  try {
    await consumeUserRateLimit(userId, "data_clear");
    const result = await clearCaptainPortfolioData(userId);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const mapped = mapDataClearError(err);
    return jsonApiError(
      {
        error: publicApiErrorMessage(err, mapped.message),
        code: mapped.code ?? "INTERNAL_ERROR",
        requestId,
      },
      mapped.status,
    );
  }
}

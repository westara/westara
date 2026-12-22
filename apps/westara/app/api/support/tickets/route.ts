import { NextResponse } from "next/server";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { getUserLocale } from "@/lib/captain/profile/user-settings";
import {
  consumeUserRateLimit,
  isRateLimitExceededError,
} from "@/lib/rate-limit";
import { createHelpContactTicket } from "@/lib/support/help-contact";
import { helpContactInputSchema } from "@/lib/support/help-contact-shared";

/**
 * In-app "Hilfe & Kontakt". Signed-in only: name, e-mail, household and tarif
 * come from the session user, never from the request body.
 */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return jsonApiError(
      { error: "Invalid JSON", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  const parsed = helpContactInputSchema.safeParse(json);
  if (!parsed.success) {
    return jsonApiError(
      { error: "Invalid input", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  try {
    await consumeUserRateLimit(userId, "support_ticket_submit");
    const locale = await getUserLocale(userId).catch(() => "de");
    const result = await createHelpContactTicket(userId, parsed.data, locale);
    if (!result) {
      return jsonApiError(
        { error: "Could not create ticket", code: "NOT_FOUND", requestId },
        404,
      );
    }
    return NextResponse.json(
      { ok: true, ref: result.ref, duplicate: result.duplicate },
      { status: result.duplicate ? 200 : 201 },
    );
  } catch (err) {
    if (isRateLimitExceededError(err)) {
      return jsonApiError(
        { error: err.message, code: "RATE_LIMITED", requestId },
        429,
      );
    }
    return mapApiError(err, {
      route: "support.tickets.create",
      userId,
      requestId,
      fallbackMessage: "Could not create ticket",
    });
  }
}

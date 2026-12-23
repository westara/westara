import { NextResponse } from "next/server";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { getApiUserId } from "@/lib/auth/session";
import {
  CancellationRateError,
  cancellationIpHash,
  markCancellationEmailed,
  recordContractCancellation,
} from "@/lib/billing/contract-cancellation";
import { sendCancellationConfirmationEmail } from "@/lib/billing/contract-cancellation-email";
import { resolveCancellationRequestLocale } from "@/lib/billing/contract-cancellation-locale-shared";
import {
  cancellationSubmitSchema,
  prepareCancellationSubmit,
} from "@/lib/billing/contract-cancellation-shared";
import { isSovereign } from "@/lib/deployment/mode";
import { toCaptainUiLocale } from "@/lib/i18n/app-request-locale-shared";
import { getClientIp } from "@/lib/request-ip";

/** Public §312k declaration. Stripe runs only for the signed-in account. */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  if (isSovereign()) {
    return jsonApiError(
      { error: "Not found", code: "NOT_FOUND", requestId },
      404,
    );
  }
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return jsonApiError(
      { error: "Invalid JSON", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  const parsed = cancellationSubmitSchema.safeParse(json);
  if (!parsed.success) {
    return jsonApiError(
      { error: "Invalid input", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  let prepared: ReturnType<typeof prepareCancellationSubmit>;
  try {
    // The form sends its UI locale. Without one, the request decides, else DE.
    prepared = prepareCancellationSubmit(
      {
        ...parsed.data,
        locale:
          parsed.data.locale ??
          toCaptainUiLocale(resolveCancellationRequestLocale(request.headers)),
      },
      new Date(),
    );
  } catch (error) {
    const code =
      error instanceof Error &&
      (error.message === "DATE_REQUIRED" || error.message === "DATE_PAST")
        ? error.message
        : "VALIDATION_ERROR";
    return jsonApiError({ error: "Invalid input", code, requestId }, 400);
  }

  let sessionUserId: string | null = null;
  try {
    sessionUserId = await getApiUserId();
  } catch {
    sessionUserId = null;
  }

  try {
    const saved = await recordContractCancellation({
      prepared,
      ipHash: cancellationIpHash(getClientIp(request.headers)),
      sessionUserId,
    });
    const emailed = await sendCancellationConfirmationEmail({
      id: saved.id,
      to: saved.callerNotice.to,
      subject: saved.callerNotice.subject,
      text: saved.callerNotice.text,
    });
    if (saved.accountNotice) {
      await sendCancellationConfirmationEmail({
        id: saved.id,
        to: saved.accountNotice.to,
        subject: saved.accountNotice.subject,
        text: saved.accountNotice.text,
      });
    }
    if (emailed) await markCancellationEmailed(saved.id, new Date());
    return NextResponse.json({
      ok: true,
      confirmationText: saved.confirmationText,
      emailed,
      requestId,
    });
  } catch (error) {
    if (error instanceof CancellationRateError) {
      return jsonApiError(
        { error: "Too many attempts", code: "RATE_LIMITED", requestId },
        429,
      );
    }
    return mapApiError(error, {
      route: "billing.cancellation",
      requestId,
      fallbackMessage: "Could not save the cancellation",
    });
  }
}

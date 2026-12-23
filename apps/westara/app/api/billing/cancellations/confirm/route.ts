import { NextResponse } from "next/server";

import { jsonApiError } from "@/lib/api/map-api-error";
import {
  REQUEST_ID_HEADER,
  resolveRequestId,
} from "@/lib/api/request-id-shared";
import { confirmCancellationByToken } from "@/lib/billing/contract-cancellation-confirm";
import { sendCancellationConfirmationEmail } from "@/lib/billing/contract-cancellation-email";
import { isSovereign } from "@/lib/deployment/mode";

export const dynamic = "force-dynamic";

function firstFormValue(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Explicit POST. Opening the email link must not cancel
 * (safe-link scanners prefetch GET).
 */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  if (isSovereign()) {
    return jsonApiError(
      { error: "Not found", code: "NOT_FOUND", requestId },
      404,
    );
  }
  const form = await request.formData().catch(() => null);
  const token = firstFormValue(form?.get("token") ?? null);
  const result = await confirmCancellationByToken({ token });
  if (result.outcome === "confirmed" && result.accountNotice) {
    await sendCancellationConfirmationEmail({
      id: result.cancellationId,
      to: result.accountNotice.to,
      subject: result.accountNotice.subject,
      text: result.accountNotice.text,
    });
  }
  const dest = new URL("/kuendigen/bestaetigen", request.url);
  dest.searchParams.set("result", result.outcome);
  const response = NextResponse.redirect(dest, 303);
  response.headers.set(REQUEST_ID_HEADER, requestId);
  return response;
}

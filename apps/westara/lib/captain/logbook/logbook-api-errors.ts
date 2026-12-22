import type { NextResponse } from "next/server";

import { LOGBOOK_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { createRequestId } from "@/lib/api/request-id-shared";
import {
  FX_RATE_MISSING_CODE,
  type FxRateMissingError,
  isFxRateMissingError,
} from "@/lib/captain/fx/fx-shared";

export function fxRateMissingMessage(err: FxRateMissingError): string {
  return `No exchange rate is available for ${err.fromCurrency} on ${err.asOfDate}. Pick another date or enter the amount in ${err.toCurrency}.`;
}

function mapFxRateMissing(
  error: unknown,
  requestId: string,
): NextResponse | null {
  if (!isFxRateMissingError(error)) return null;
  const message =
    "fromCurrency" in error && error.fromCurrency
      ? fxRateMissingMessage(error)
      : "No exchange rate is available for that date. Pick another date or enter the amount in your base currency.";
  return jsonApiError(
    { error: message, code: FX_RATE_MISSING_CODE, requestId },
    422,
  );
}

/** Map domain create-error codes to HTTP JSON responses (transport layer). */
export function mapLogbookTransactionCreateError(
  error: unknown,
  options?: { userId?: string | null; requestId?: string },
): NextResponse {
  const requestId = options?.requestId ?? createRequestId();
  return (
    mapFxRateMissing(error, requestId) ??
    mapApiError(error, {
      route: "logbook.transactions.create",
      userId: options?.userId,
      requestId,
      domainMessages: LOGBOOK_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not create transaction.",
    })
  );
}

/** Map domain update-error codes to HTTP JSON responses. */
export function mapLogbookTransactionUpdateError(
  error: unknown,
  options?: { userId?: string | null; requestId?: string },
): NextResponse {
  const requestId = options?.requestId ?? createRequestId();
  return (
    mapFxRateMissing(error, requestId) ??
    mapApiError(error, {
      route: "logbook.transactions.update",
      userId: options?.userId,
      requestId,
      domainMessages: LOGBOOK_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not update transaction.",
    })
  );
}

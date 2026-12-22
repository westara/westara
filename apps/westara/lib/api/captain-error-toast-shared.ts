/**
 * Pure helpers for calm API error toasts.
 * Server failures (5xx / network) may include a request id for support grepping.
 */

import { CaptainFetchError } from "@/lib/api/captain-fetch-shared";

export type CaptainErrorMeta = {
  message: string;
  status: number | null;
  requestId: string | null;
  code: string | null;
  isServerError: boolean;
  isNetworkFailure: boolean;
};

function statusFromError(err: unknown): number | null {
  if (err instanceof CaptainFetchError) return err.status;
  if (
    err &&
    typeof err === "object" &&
    "status" in err &&
    typeof (err as { status: unknown }).status === "number"
  ) {
    return (err as { status: number }).status;
  }
  return null;
}

function codeFromError(err: unknown): string | null {
  if (err instanceof CaptainFetchError && err.code?.trim()) {
    return err.code.trim();
  }
  if (
    err &&
    typeof err === "object" &&
    "code" in err &&
    typeof (err as { code: unknown }).code === "string" &&
    (err as { code: string }).code.trim()
  ) {
    return (err as { code: string }).code.trim();
  }
  return null;
}

/** 503 with a product code is paused/unavailable, not a crash to report. */
export function isCaptainAvailabilityFailure(
  status: number | null,
  code: string | null | undefined,
): boolean {
  if (status !== 503) return false;
  const trimmed = code?.trim();
  if (!trimmed || trimmed === "INTERNAL") return false;
  return true;
}

function requestIdFromError(err: unknown): string | null {
  if (err instanceof CaptainFetchError && err.requestId) {
    return err.requestId;
  }
  if (
    err &&
    typeof err === "object" &&
    "requestId" in err &&
    typeof (err as { requestId: unknown }).requestId === "string" &&
    (err as { requestId: string }).requestId.trim()
  ) {
    return (err as { requestId: string }).requestId.trim();
  }
  return null;
}

export function isCaptainServerErrorStatus(status: number | null): boolean {
  if (status == null) return false;
  return status >= 500 || status === 0;
}

export function isCaptainNetworkFailureMessage(message: string): boolean {
  return (
    message === "Load failed" ||
    message === "Failed to fetch" ||
    message === "NetworkError when attempting to fetch resource." ||
    /networkerror|failed to fetch|load failed/i.test(message)
  );
}

/** Extract status, message, and request id from fetch / domain errors. */
export function extractCaptainErrorMeta(
  err: unknown,
  fallbackMessage = "Something went wrong. Try again shortly.",
): CaptainErrorMeta {
  const rawMessage =
    typeof err === "string" && err.trim()
      ? err.trim()
      : err instanceof Error && err.message.trim()
        ? err.message.trim()
        : "";
  const message =
    rawMessage && !/^Failed query:/i.test(rawMessage)
      ? rawMessage
      : fallbackMessage;
  const status = statusFromError(err);
  const code = codeFromError(err);
  const isNetworkFailure =
    err instanceof TypeError || isCaptainNetworkFailureMessage(message);
  const isServerError =
    isNetworkFailure ||
    (isCaptainServerErrorStatus(status) &&
      !isCaptainAvailabilityFailure(status, code));
  const requestId = requestIdFromError(err);

  return {
    message,
    status,
    requestId,
    code,
    isServerError,
    isNetworkFailure,
  };
}

/**
 * Append "Reference {id}" for server/network failures only.
 * Client validation (4xx) stays clean without a support code.
 */
export function appendCaptainErrorReference(
  description: string,
  requestId: string | null | undefined,
  isServerError: boolean,
  formatRef: (requestId: string) => string,
): string {
  if (!isServerError || !requestId?.trim()) return description;
  const ref = formatRef(requestId.trim());
  if (!description.trim()) return ref;
  if (description.includes(requestId.trim())) return description;
  return `${description} · ${ref}`;
}

/** Build toast description from an unknown error. */
export function buildCaptainErrorToastDescription(
  err: unknown,
  options: {
    fallbackMessage?: string;
    networkMessage?: string;
    formatRef: (requestId: string) => string;
    /** Replace a known English API sentence or machine code. */
    localizeMessage?: (input: {
      message: string;
      code: string | null;
    }) => string;
  },
): string {
  const meta = extractCaptainErrorMeta(err, options.fallbackMessage);
  const raw =
    meta.isNetworkFailure && options.networkMessage
      ? options.networkMessage
      : meta.message;
  const localized =
    !meta.isNetworkFailure && options.localizeMessage
      ? options.localizeMessage({ message: raw, code: meta.code }).trim()
      : "";
  const base = localized || raw;
  return appendCaptainErrorReference(
    base,
    meta.requestId,
    meta.isServerError,
    options.formatRef,
  );
}

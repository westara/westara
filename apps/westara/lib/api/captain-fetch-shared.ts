/**
 * Browser-safe JSON fetch for captain APIs.
 * Attaches request ids, parses error envelopes, and normalizes failures.
 */

import {
  type ApiErrorBody,
  parseApiErrorBody,
} from "@/lib/api/api-error-body-shared";
import {
  createRequestId,
  REQUEST_ID_HEADER,
} from "@/lib/api/request-id-shared";

export class CaptainFetchError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly requestId?: string;
  readonly feature?: string;
  readonly quota?: string;
  readonly body: ApiErrorBody | null;

  constructor(
    message: string,
    options: {
      status: number;
      code?: string;
      requestId?: string;
      feature?: string;
      quota?: string;
      body?: ApiErrorBody | null;
    },
  ) {
    super(message);
    this.name = "CaptainFetchError";
    this.status = options.status;
    this.code = options.code;
    this.requestId = options.requestId;
    this.feature = options.feature;
    this.quota = options.quota;
    this.body = options.body ?? null;
  }
}

export type CaptainFetchOptions = RequestInit & {
  /** Override generated request id. */
  requestId?: string;
  /** When true, do not throw on !ok — return { ok: false, ... }. */
  throwOnError?: boolean;
};

export type CaptainFetchResult<T> =
  | { ok: true; data: T; status: number; requestId: string }
  | {
      ok: false;
      status: number;
      requestId: string;
      error: string;
      code?: string;
      feature?: string;
      quota?: string;
      body: ApiErrorBody | null;
      /** Full JSON body (e.g. POSSIBLE_DUPLICATE matches). */
      raw: unknown;
    };

async function readJsonSafe(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return { error: text.slice(0, 200) };
  }
}

/**
 * fetch JSON with x-request-id. Throws CaptainFetchError unless throwOnError is false.
 */
export async function captainFetchJson<T = unknown>(
  input: string,
  options: CaptainFetchOptions = {},
): Promise<T> {
  const result = await captainFetchResult<T>(input, options);
  if (!result.ok) {
    throw new CaptainFetchError(result.error, {
      status: result.status,
      code: result.code,
      requestId: result.requestId,
      feature: result.feature,
      quota: result.quota,
      body: result.body,
    });
  }
  return result.data;
}

/** Build a throwable from a failed captainFetchResult. */
export function captainFetchErrorFromResult(
  result: Extract<CaptainFetchResult<unknown>, { ok: false }>,
): CaptainFetchError {
  return new CaptainFetchError(result.error, {
    status: result.status,
    code: result.code,
    requestId: result.requestId,
    feature: result.feature,
    quota: result.quota,
    body: result.body,
  });
}

/** Non-throwing variant for callers that branch on ok. */
export async function captainFetchResult<T = unknown>(
  input: string,
  options: CaptainFetchOptions = {},
): Promise<CaptainFetchResult<T>> {
  const requestId = options.requestId ?? createRequestId();
  const headers = new Headers(options.headers);
  if (!headers.has(REQUEST_ID_HEADER)) {
    headers.set(REQUEST_ID_HEADER, requestId);
  }
  if (
    options.body != null &&
    !(options.body instanceof FormData) &&
    !headers.has("Content-Type")
  ) {
    headers.set("Content-Type", "application/json");
  }

  const { requestId: _rid, throwOnError: _toe, ...init } = options;
  const response = await fetch(input, { ...init, headers });
  const responseRequestId =
    response.headers.get(REQUEST_ID_HEADER)?.trim() || requestId;
  const json = await readJsonSafe(response);

  if (!response.ok) {
    const body = parseApiErrorBody(json);
    const error =
      body?.error ??
      (response.status === 401
        ? "Unauthorized"
        : "Something went wrong. Try again shortly.");
    return {
      ok: false,
      status: response.status,
      requestId: body?.requestId ?? responseRequestId,
      error,
      code: body?.code,
      feature: body?.feature,
      quota: body?.quota,
      body,
      raw: json,
    };
  }

  return {
    ok: true,
    data: json as T,
    status: response.status,
    requestId: responseRequestId,
  };
}

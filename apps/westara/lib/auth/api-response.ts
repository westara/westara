import { NextResponse } from "next/server";

import { REQUEST_ID_HEADER } from "@/lib/api/request-id-shared";

export function unauthorizedJson(requestId?: string) {
  const headers = new Headers();
  if (requestId) headers.set(REQUEST_ID_HEADER, requestId);
  return NextResponse.json(
    {
      error: "Unauthorized",
      code: "UNAUTHORIZED",
      ...(requestId ? { requestId } : {}),
    },
    { status: 401, headers },
  );
}

/** Plain Response for streaming routes (e.g. AI chat) that cannot return NextResponse. */
export function unauthorizedResponse(requestId?: string) {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (requestId) headers.set(REQUEST_ID_HEADER, requestId);
  return new Response(
    JSON.stringify({
      error: "Unauthorized",
      code: "UNAUTHORIZED",
      ...(requestId ? { requestId } : {}),
    }),
    { status: 401, headers },
  );
}

export function jsonError(
  message: string,
  status = 500,
  options?: { code?: string; requestId?: string },
) {
  const headers = new Headers();
  if (options?.requestId) headers.set(REQUEST_ID_HEADER, options.requestId);
  return NextResponse.json(
    {
      error: message,
      ...(options?.code ? { code: options.code } : {}),
      ...(options?.requestId ? { requestId: options.requestId } : {}),
    },
    { status, headers },
  );
}

/** Success JSON with optional request-id header (auth/setup write paths). */
export function jsonOk(data: Record<string, unknown>, requestId?: string) {
  const headers = new Headers();
  if (requestId) headers.set(REQUEST_ID_HEADER, requestId);
  return NextResponse.json(data, { headers });
}

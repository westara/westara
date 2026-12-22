import { NextResponse } from "next/server";

import {
  REQUEST_ID_HEADER,
  resolveRequestId,
} from "@/lib/api/request-id-shared";
import { withdrawNotesByToken } from "@/lib/captain/comms/email-notes-consent";
import { isSafeNotesToken } from "@/lib/captain/comms/email-notes-consent-shared";
import { getClientIp } from "@/lib/request-ip";

export const dynamic = "force-dynamic";

function tokenFromRequest(request: Request): string {
  const url = new URL(request.url);
  return url.searchParams.get("token")?.trim() ?? "";
}

async function tokenFromForm(request: Request): Promise<string> {
  const contentType = request.headers.get("content-type") ?? "";
  if (
    !contentType.includes("application/x-www-form-urlencoded") &&
    !contentType.includes("multipart/form-data")
  ) {
    return "";
  }
  const form = await request.formData();
  const value = form.get("token");
  return typeof value === "string" ? value.trim() : "";
}

async function actor(request: Request) {
  return {
    ip: getClientIp(request.headers),
    userAgent: request.headers.get("user-agent"),
  };
}

/**
 * RFC 8058 one-click posts the token on the query string and expects 200.
 * The human page posts the token in the body and follows a redirect.
 * GET of this route only redirects. It does not withdraw.
 */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const queryToken = tokenFromRequest(request);
  const bodyToken = queryToken ? "" : await tokenFromForm(request);
  const token = queryToken || bodyToken;
  const outcome = isSafeNotesToken(token)
    ? await withdrawNotesByToken(token, await actor(request))
    : "invalid";
  if (!queryToken && bodyToken) {
    const dest = new URL("/notes/unsubscribe", request.url);
    dest.searchParams.set("result", outcome);
    return NextResponse.redirect(dest, 303);
  }
  return new NextResponse(null, {
    status: 200,
    headers: { [REQUEST_ID_HEADER]: requestId },
  });
}

/** Human fallback — same token, then the result page. */
export async function GET(request: Request) {
  const token = tokenFromRequest(request);
  const dest = new URL("/notes/unsubscribe", request.url);
  if (token) dest.searchParams.set("token", token);
  return NextResponse.redirect(dest, 303);
}

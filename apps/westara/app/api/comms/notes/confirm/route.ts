import { NextResponse } from "next/server";

import {
  REQUEST_ID_HEADER,
  resolveRequestId,
} from "@/lib/api/request-id-shared";
import { confirmNotesByToken } from "@/lib/captain/comms/email-notes-consent";
import { isSafeNotesToken } from "@/lib/captain/comms/email-notes-consent-shared";
import { getClientIp } from "@/lib/request-ip";

export const dynamic = "force-dynamic";

function firstFormValue(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Explicit POST — GET /notes/confirm must not complete DOI
 * (safe-link scanners prefetch GET).
 */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const form = await request.formData().catch(() => null);
  const token = firstFormValue(form?.get("token") ?? null);
  const outcome = isSafeNotesToken(token)
    ? await confirmNotesByToken(token, {
        ip: getClientIp(request.headers),
        userAgent: request.headers.get("user-agent"),
      })
    : "invalid";

  const dest = new URL("/notes/confirm", request.url);
  dest.searchParams.set("token", token);
  dest.searchParams.set("result", outcome);
  const response = NextResponse.redirect(dest, 303);
  response.headers.set(REQUEST_ID_HEADER, requestId);
  return response;
}

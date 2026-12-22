import { timingSafeEqual } from "node:crypto";

import { NextResponse } from "next/server";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { contactClientIp } from "@/lib/captain/contact/contact-inquiry-shared";
import {
  helpPublicVoterHash,
  saveHelpPublicVote,
} from "@/lib/captain/help/help-public-vote";
import { helpUsefulSubmitSchema } from "@/lib/captain/help/help-useful-shared";
import { getClientIp } from "@/lib/request-ip";

function intakeAuthorized(request: Request): boolean {
  const secret = process.env.CONTACT_INTAKE_SECRET?.trim();
  if (!secret) return true;
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ")
    ? header.slice("Bearer ".length)
    : "";
  const left = Buffer.from(token);
  const right = Buffer.from(secret);
  if (left.length !== right.length || left.length === 0) return false;
  return timingSafeEqual(left, right);
}

/**
 * Visitor IP is trusted only after the same intake bearer as website contact.
 * With no secret, the forwarded header is ignored.
 */
function voterIp(request: Request): string | null {
  const secret = process.env.CONTACT_INTAKE_SECRET?.trim();
  const forwarded = secret
    ? contactClientIp(request.headers.get("x-contact-client-ip"))
    : null;
  return forwarded ?? contactClientIp(getClientIp(request.headers));
}

/** Public help-page yes/no. Marketing-web proxies here. No captain session. */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  if (!intakeAuthorized(request)) {
    return jsonApiError(
      { error: "Unauthorized", code: "UNAUTHORIZED", requestId },
      401,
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

  const parsed = helpUsefulSubmitSchema.safeParse(json);
  if (!parsed.success) {
    return jsonApiError(
      { error: "Invalid input", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  const ip = voterIp(request);
  const voterHash = ip
    ? helpPublicVoterHash(ip)
    : process.env.NODE_ENV === "development"
      ? helpPublicVoterHash("development")
      : null;
  if (!voterHash) {
    return jsonApiError(
      { error: "Could not save vote", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  try {
    const result = await saveHelpPublicVote({
      voterHash,
      itemId: parsed.data.itemId,
      value: parsed.data.value,
    });
    if (result === "rate") {
      return jsonApiError(
        { error: "Too many votes", code: "RATE_LIMITED", requestId },
        429,
      );
    }
    return NextResponse.json({ ok: true, requestId });
  } catch (error) {
    return mapApiError(error, {
      route: "help.public-vote",
      requestId,
      fallbackMessage: "Could not save vote",
    });
  }
}

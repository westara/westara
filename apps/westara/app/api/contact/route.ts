import { timingSafeEqual } from "node:crypto";

import { NextResponse } from "next/server";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import {
  markContactConfirmationSent,
  prepareContactInquiry,
  saveContactInquiry,
} from "@/lib/captain/contact/contact-inquiry";
import { sendContactConfirmationEmail } from "@/lib/captain/contact/contact-inquiry-email";
import {
  contactClientIp,
  contactInquirySubmitSchema,
  isContactHoneypotTripped,
} from "@/lib/captain/contact/contact-inquiry-shared";
import { notifyContactInquiry } from "@/lib/ops/contact-staff-alerts";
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
 * The forwarded IP is trusted only after the intake bearer matched.
 * A missing or non-IP header falls back to the hop this process sees,
 * so the hourly IP cap stays on. With no secret, the header is ignored.
 */
function contactIpForIntake(request: Request): string | null {
  const secret = process.env.CONTACT_INTAKE_SECRET?.trim();
  const forwarded = secret
    ? contactClientIp(request.headers.get("x-contact-client-ip"))
    : null;
  return forwarded ?? contactClientIp(getClientIp(request.headers));
}

/** Public website contact form. Marketing-web proxies here. */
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

  if (isContactHoneypotTripped(json)) {
    return NextResponse.json({ ok: true, emailed: false, requestId });
  }

  const parsed = contactInquirySubmitSchema.safeParse(json);
  if (!parsed.success) {
    return jsonApiError(
      { error: "Invalid input", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  let prepared: ReturnType<typeof prepareContactInquiry>;
  try {
    prepared = prepareContactInquiry(parsed.data, {
      clientIp: contactIpForIntake(request),
      userAgent:
        request.headers.get("x-contact-user-agent") ??
        request.headers.get("user-agent"),
    });
  } catch (err) {
    if (err instanceof Error && err.message === "SCREENSHOT") {
      return jsonApiError(
        { error: "Screenshot is too large", code: "SCREENSHOT", requestId },
        400,
      );
    }
    return mapApiError(err, {
      route: "contact.submit",
      requestId,
      fallbackMessage: "Could not save the message",
    });
  }

  try {
    const saved = await saveContactInquiry(prepared);
    if (saved.kind === "rate") {
      return jsonApiError(
        { error: "Too many messages", code: "RATE_LIMITED", requestId },
        429,
      );
    }

    let emailed = Boolean(saved.row.confirmationSentAt);
    if (!emailed) {
      emailed = await sendContactConfirmationEmail({
        inquiryId: saved.row.id,
        to: prepared.email,
        locale: prepared.locale,
        message: prepared.message,
      });
      if (emailed) await markContactConfirmationSent(saved.row.id);
    }

    if (!saved.row.duplicate) {
      await notifyContactInquiry({
        inquiryId: saved.row.id,
        name: prepared.name,
        email: prepared.email,
        topic: prepared.topic,
        where: prepared.whereId ?? null,
        plan: prepared.planId ?? null,
        locale: prepared.locale,
        message: prepared.message,
        hasScreenshot: Boolean(prepared.screenshotData),
      });
    }

    return NextResponse.json({ ok: true, emailed, requestId });
  } catch (error) {
    return mapApiError(error, {
      route: "contact.submit",
      requestId,
      fallbackMessage: "Could not save the message",
    });
  }
}

import { NextResponse } from "next/server";
import { z } from "zod";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  dismissNotesPrompt,
  getEmailNotesConsent,
  recordNotesOptIn,
  sendProductNotesWelcomeIfNeeded,
  withdrawNotesByUser,
} from "@/lib/captain/comms/email-notes-consent";
import { canSendProductNotes } from "@/lib/captain/comms/email-notes-consent-shared";
import { resolveRequestAppLocale } from "@/lib/i18n/resolve-locale";
import { logger } from "@/lib/logger";
import { getClientIp } from "@/lib/request-ip";

const patchSchema = z
  .object({
    enabled: z.boolean().optional(),
    dismissPrompt: z.boolean().optional(),
    /** Ignored. The server resolves the sentence from the catalog. */
    notesConsentText: z.string().max(2000).optional(),
    notesConsentTextKey: z.string().max(80).optional(),
  })
  .strict();

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  try {
    const notesConsent = await getEmailNotesConsent(userId);
    if (
      canSendProductNotes(notesConsent.status) &&
      !notesConsent.welcomeSentAt
    ) {
      void sendProductNotesWelcomeIfNeeded(userId).catch((error) => {
        logger.error("comms.email_notes.welcome_retry_failed", {
          userId,
          error: error instanceof Error ? error.message : String(error),
        });
      });
    }
    return NextResponse.json({ ok: true, notesConsent });
  } catch (error) {
    return mapApiError(error, {
      route: "settings.email-notes.get",
      userId,
      requestId,
      fallbackMessage: "Could not load notes settings.",
    });
  }
}

export async function PATCH(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let body: z.infer<typeof patchSchema>;
  try {
    const json: unknown = await request.json();
    body = patchSchema.parse(json);
  } catch {
    return jsonApiError(
      { error: "Invalid body", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  try {
    if (body.dismissPrompt === true) {
      const notesConsent = await dismissNotesPrompt(userId);
      return NextResponse.json({ ok: true, notesConsent });
    }

    if (body.enabled === true) {
      const locale = await resolveRequestAppLocale();
      const { snapshot } = await recordNotesOptIn(userId, "profile", {
        ip: getClientIp(request.headers),
        userAgent: request.headers.get("user-agent"),
        locale,
        clientCheckboxText: body.notesConsentText,
        clientTextKey: body.notesConsentTextKey,
      });
      return NextResponse.json({ ok: true, notesConsent: snapshot });
    }

    if (body.enabled === false) {
      const notesConsent = await withdrawNotesByUser(userId);
      return NextResponse.json({ ok: true, notesConsent });
    }

    const notesConsent = await getEmailNotesConsent(userId);
    return NextResponse.json({ ok: true, notesConsent });
  } catch (error) {
    return mapApiError(error, {
      route: "settings.email-notes.patch",
      userId,
      requestId,
      fallbackMessage: "Could not update notes settings.",
    });
  }
}

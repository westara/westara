import "server-only";

import { householdInviteRoleLabel } from "@/lib/auth/household-invite-email-copy-shared";
import {
  buildHouseholdInviteEmailHtml,
  buildHouseholdInviteEmailSubject,
  buildHouseholdInviteEmailText,
  buildHouseholdInviteUrl,
} from "@/lib/auth/household-invite-email-shared";
import { resolveEmailLegalFooter } from "@/lib/email/email-legal-footer";
import {
  isResendConfigured,
  sendCaptainEmail,
} from "@/lib/email/resend-client";
import { resolveUserEmailLocale } from "@/lib/email/user-email-locale";
import type { AppRequestLocale } from "@/lib/i18n/app-request-locale-shared";
import { logger } from "@/lib/logger";

export {
  buildHouseholdInviteEmailHtml,
  buildHouseholdInviteEmailSubject,
  buildHouseholdInviteEmailText,
  buildHouseholdInviteUrl,
} from "@/lib/auth/household-invite-email-shared";

/**
 * False when no mail provider is set up (and not in local dev, where the
 * invite link is only logged). Invites check this before writing anything.
 */
export function canSendHouseholdInviteEmail(): boolean {
  return isResendConfigured() || process.env.NODE_ENV === "development";
}

export async function sendHouseholdInviteEmail(input: {
  email: string;
  token: string;
  householdName: string;
  inviterName: string;
  role: "admin" | "member" | "viewer";
  /** Overrides the inviter's stored language. */
  locale?: AppRequestLocale;
  actorUserId?: string;
  householdId?: string;
}): Promise<void> {
  const normalized = input.email.trim().toLowerCase();
  const baseUrl =
    process.env.NEXTAUTH_URL ?? process.env.AUTH_URL ?? "http://localhost:3003";
  const inviteUrl = buildHouseholdInviteUrl(baseUrl, input.token);

  if (process.env.NODE_ENV === "development") {
    logger.debug("household.invite.dev", {
      email: normalized,
      inviteUrl,
      householdName: input.householdName,
    });
  }

  if (isResendConfigured()) {
    // The invitee may have no account yet, so the mail follows the inviter.
    const locale =
      input.locale ?? (await resolveUserEmailLocale(input.actorUserId));
    const roleLabel = householdInviteRoleLabel(locale, input.role);
    const footer = await resolveEmailLegalFooter({ locale });
    const html = buildHouseholdInviteEmailHtml({
      assetOrigin: baseUrl,
      inviteUrl,
      householdName: input.householdName,
      inviterName: input.inviterName,
      roleLabel,
      legalFooterHtml: footer.html,
      locale,
    });
    const text = buildHouseholdInviteEmailText({
      inviteUrl,
      householdName: input.householdName,
      inviterName: input.inviterName,
      roleLabel,
      legalFooterText: footer.text,
      locale,
    });
    const result = await sendCaptainEmail({
      to: normalized,
      subject: buildHouseholdInviteEmailSubject(input.householdName, locale),
      html,
      text,
      actor: {
        userId: input.actorUserId,
        householdId: input.householdId,
      },
    });
    if (!result.ok) {
      logger.error("household.invite.send_failed", {
        email: normalized,
        error: result.error,
      });
      if (process.env.NODE_ENV !== "development") {
        throw new Error("Failed to send invite email");
      }
    } else {
      logger.info("household.invite.sent", { email: normalized });
      return;
    }
  }

  if (process.env.NODE_ENV !== "development") {
    throw new Error("Email provider is not configured");
  }
}

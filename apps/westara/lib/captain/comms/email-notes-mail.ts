import "server-only";

import {
  buildAuthCtaButtonHtml,
  buildAuthEmailHtml,
} from "@/lib/auth/auth-email-copy-shared";
import { resolveAuthEmailLocale } from "@/lib/auth/auth-email-locale";
import {
  isValidResendApiKey,
  shouldBypassOutboundEmailForE2e,
} from "@/lib/auth/email-provider-shared";
import { resolveEmailLegalFooter } from "@/lib/email/email-legal-footer";
import { sendCaptainEmail } from "@/lib/email/resend-client";
import type { AppRequestLocale } from "@/lib/i18n/app-request-locale-shared";
import { isAppRequestLocale } from "@/lib/i18n/app-request-locale-shared";
import { logger } from "@/lib/logger";

import {
  buildNotesConfirmUrl,
  buildRfc8058UnsubscribeHeaders,
} from "./email-notes-consent-shared";
import {
  emailNotesConfirmMailCopy,
  emailNotesDraftChromeCopy,
  emailNotesWelcomeMailCopy,
} from "./email-notes-copy-shared";
import { notesDraftBodyToHtml } from "./email-notes-send-shared";

export function notesProductOrigin(): string {
  return (
    process.env.NEXTAUTH_URL ?? process.env.AUTH_URL ?? "http://localhost:3003"
  );
}

let lastConfirmTokenForTests: string | null = null;

/** Vitest only — last token passed to {@link sendProductNotesConfirmEmail}. */
export function getLastNotesConfirmTokenForTests(): string | null {
  return lastConfirmTokenForTests;
}

export function resetLastNotesConfirmTokenForTests(): void {
  lastConfirmTokenForTests = null;
}

function shouldBypassNotesConfirmSend(to: string): boolean {
  if (shouldBypassOutboundEmailForE2e(to)) return true;
  if (process.env.NODE_ENV !== "test") return false;
  const at = to.lastIndexOf("@");
  const domain = at >= 0 ? to.slice(at + 1) : "";
  return domain === "example.com" || domain === "example.org";
}

export async function sendProductNotesConfirmEmail(input: {
  email: string;
  token: string;
  locale?: string | null;
}): Promise<void> {
  const normalized = input.email.trim().toLowerCase();
  const locale: AppRequestLocale = isAppRequestLocale(input.locale)
    ? input.locale
    : await resolveAuthEmailLocale();
  const copy = emailNotesConfirmMailCopy(locale);
  const confirmUrl = buildNotesConfirmUrl(notesProductOrigin(), input.token);
  lastConfirmTokenForTests = input.token;

  if (process.env.NODE_ENV === "development") {
    logger.debug("comms.email_notes.confirm_dev", {
      email: normalized,
      confirmUrl,
    });
  }

  if (shouldBypassNotesConfirmSend(normalized)) {
    logger.info("comms.email_notes.confirm_test_bypass", {
      email: normalized,
    });
    return;
  }

  if (!isValidResendApiKey(process.env.RESEND_API_KEY)) {
    if (process.env.NODE_ENV !== "development") {
      throw new Error("Email provider is not configured");
    }
    return;
  }

  const result = await sendCaptainEmail({
    to: normalized,
    actor: { email: normalized },
    subject: copy.subject,
    html: buildAuthEmailHtml({
      assetOrigin: notesProductOrigin(),
      headline: copy.headline,
      introHtml: copy.introHtml,
      ctaHtml: buildAuthCtaButtonHtml(confirmUrl, copy.ctaLabel),
      expiresHtml: copy.expiresHtml,
    }),
  });

  if (!result.ok) {
    logger.error("comms.email_notes.confirm_send_failed", {
      email: normalized,
      error: result.error,
    });
    if (process.env.NODE_ENV !== "development") {
      throw new Error(`Failed to send notes confirmation: ${result.error}`);
    }
    return;
  }

  logger.info("comms.email_notes.confirm_sent", { email: normalized });
}

export async function sendProductNotesWelcomeEmail(input: {
  email: string;
  locale?: string | null;
  openUrl: string;
  unsubscribePageUrl: string;
  unsubscribeApiUrl: string;
}): Promise<boolean> {
  const normalized = input.email.trim().toLowerCase();
  const locale: AppRequestLocale = isAppRequestLocale(input.locale)
    ? input.locale
    : await resolveAuthEmailLocale();
  const copy = emailNotesWelcomeMailCopy(locale);
  const unsubHtml = `<a href="${input.unsubscribePageUrl}">${copy.unsubHtml}</a>`;

  if (shouldBypassNotesConfirmSend(normalized)) {
    logger.info("comms.email_notes.welcome_test_bypass", {
      email: normalized,
    });
    return true;
  }

  if (!isValidResendApiKey(process.env.RESEND_API_KEY)) {
    if (process.env.NODE_ENV === "development") return true;
    logger.error("comms.email_notes.welcome_unconfigured", {
      email: normalized,
    });
    return false;
  }

  const footer = await resolveEmailLegalFooter({ locale });
  const result = await sendCaptainEmail({
    to: normalized,
    actor: { email: normalized },
    subject: copy.subject,
    html: buildAuthEmailHtml({
      assetOrigin: notesProductOrigin(),
      headline: copy.headline,
      introHtml: copy.introHtml,
      ctaHtml: buildAuthCtaButtonHtml(input.openUrl, copy.ctaLabel),
      expiresHtml: unsubHtml,
      legalFooterHtml: footer.html,
    }),
    headers: buildRfc8058UnsubscribeHeaders(input.unsubscribeApiUrl),
  });

  if (!result.ok) {
    logger.error("comms.email_notes.welcome_send_failed", {
      email: normalized,
      error: result.error,
    });
    return false;
  }

  logger.info("comms.email_notes.welcome_sent", { email: normalized });
  return true;
}

export async function sendProductNotesDraftEmail(input: {
  email: string;
  locale?: string | null;
  subject: string;
  body: string;
  openUrl: string;
  unsubscribePageUrl: string;
  unsubscribeApiUrl: string;
}): Promise<boolean> {
  const normalized = input.email.trim().toLowerCase();
  const locale: AppRequestLocale = isAppRequestLocale(input.locale)
    ? input.locale
    : await resolveAuthEmailLocale();
  const chrome = emailNotesDraftChromeCopy(locale);
  const unsubHtml = `<a href="${input.unsubscribePageUrl}">${chrome.unsubHtml}</a>`;

  if (shouldBypassNotesConfirmSend(normalized)) {
    logger.info("comms.email_notes.draft_test_bypass", {
      email: normalized,
    });
    return true;
  }

  if (!isValidResendApiKey(process.env.RESEND_API_KEY)) {
    logger.error("comms.email_notes.draft_unconfigured", {
      email: normalized,
    });
    return false;
  }

  const footer = await resolveEmailLegalFooter({ locale });
  const result = await sendCaptainEmail({
    to: normalized,
    actor: { email: normalized },
    subject: input.subject,
    html: buildAuthEmailHtml({
      assetOrigin: notesProductOrigin(),
      introHtml: notesDraftBodyToHtml(input.body),
      ctaHtml: buildAuthCtaButtonHtml(input.openUrl, chrome.ctaLabel),
      expiresHtml: unsubHtml,
      legalFooterHtml: footer.html,
    }),
    headers: buildRfc8058UnsubscribeHeaders(input.unsubscribeApiUrl),
  });

  if (!result.ok) {
    logger.error("comms.email_notes.draft_send_failed", {
      email: normalized,
      error: result.error,
    });
    return false;
  }

  logger.info("comms.email_notes.draft_sent", { email: normalized });
  return true;
}

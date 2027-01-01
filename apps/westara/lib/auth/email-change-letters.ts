import "server-only";

import { withLocaleQueryParam } from "@captain/marketing-shared";
import { eq } from "drizzle-orm";

import {
  buildAuthCtaButtonHtml,
  buildAuthEmailHtml,
  buildAuthEmailText,
  captainMailGreetingName,
} from "@/lib/auth/auth-email-copy-shared";
import { resolveAuthEmailLocale } from "@/lib/auth/auth-email-locale";
import { formatSessionEmailTime } from "@/lib/auth/captain-session-email-shared";
import {
  captainAppOrigin,
  captainEmailAssetOrigin,
} from "@/lib/auth/captain-sessions";
import {
  buildEmailChangeNotice,
  emailChangeLinkCopy,
} from "@/lib/auth/email-change-email-shared";
import { withServiceDb } from "@/lib/db";
import { profiles, users } from "@/lib/db/auth-schema";
import { resolveEmailLegalFooter } from "@/lib/email/email-legal-footer";
import {
  isResendConfigured,
  sendCaptainEmail,
} from "@/lib/email/resend-client";
import { logger } from "@/lib/logger";
import { scheduleServerAfter } from "@/lib/server-after";

/**
 * To the new address. A typo sends it to a stranger, so it names neither the
 * person nor the current address. False when it could not be sent.
 */
export async function sendEmailChangeLink(input: {
  userId: string;
  email: string;
  token: string;
}): Promise<boolean> {
  const { userId, email, token } = input;
  const locale = await resolveAuthEmailLocale();
  const url = new URL("/confirm-email", captainAppOrigin());
  url.searchParams.set("token", token);
  const confirmUrl = withLocaleQueryParam(url.toString(), locale);
  if (process.env.NODE_ENV === "development") {
    logger.debug("auth.email_change.dev", { email, confirmUrl });
    if (!isResendConfigured()) return true;
  }
  const copy = emailChangeLinkCopy(locale, email);
  const footer = await resolveEmailLegalFooter({ locale });
  const result = await sendCaptainEmail({
    to: email,
    subject: copy.subject,
    text: buildAuthEmailText({
      intro: copy.introText,
      verifyUrl: confirmUrl,
      ctaLabel: copy.ctaLabel,
      expires: copy.expires,
      ignore: copy.ignore,
      legalFooterText: footer.text,
    }),
    html: buildAuthEmailHtml({
      assetOrigin: captainEmailAssetOrigin(),
      headline: copy.headline,
      introHtml: copy.introHtml,
      ctaHtml: buildAuthCtaButtonHtml(confirmUrl, copy.ctaLabel),
      expiresHtml: copy.expires,
      ignoreHtml: copy.ignore,
      legalFooterHtml: footer.html,
    }),
    actor: { userId },
  });
  if (!result.ok) {
    logger.error("auth.email_change.send_failed", {
      userId,
      message: result.error,
    });
  }
  return result.ok;
}

/**
 * To the current address, at once: while the change still waits, its owner can
 * stop it. A failed mail never undoes the request.
 */
export function scheduleEmailChangeNotice(input: {
  userId: string;
  newEmail: string;
}): void {
  const at = new Date();
  scheduleServerAfter("auth.email_change_notice", () => sendNotice(input, at));
}

async function sendNotice(
  { userId, newEmail }: { userId: string; newEmail: string },
  at: Date,
): Promise<void> {
  try {
    const [user] = await withServiceDb((db) =>
      db
        .select({
          email: users.email,
          name: users.name,
          timezone: profiles.timezone,
          displayName: profiles.displayName,
        })
        .from(users)
        .leftJoin(profiles, eq(profiles.id, users.id))
        .where(eq(users.id, userId))
        .limit(1),
    );
    if (!user) return;
    const locale = await resolveAuthEmailLocale();
    const mail = buildEmailChangeNotice({
      locale,
      newEmail,
      timeLabel: formatSessionEmailTime(at, locale, user.timezone),
      securityUrl: `${captainAppOrigin()}/settings/security`,
      assetOrigin: captainEmailAssetOrigin(),
      greetingName: captainMailGreetingName(user),
    });
    const result = await sendCaptainEmail({
      to: user.email,
      ...mail,
      actor: { userId, email: user.email },
    });
    if (!result.ok) throw new Error(result.error);
  } catch (error) {
    logger.error("auth.email_change.notice_failed", {
      userId,
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

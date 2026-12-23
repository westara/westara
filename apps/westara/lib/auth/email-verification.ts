import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { withLocaleQueryParam } from "@captain/marketing-shared";
import { and, eq, gt } from "drizzle-orm";
import {
  authEmailGreeting,
  buildAuthCtaButtonHtml,
  buildAuthEmailHtml,
  buildAuthEmailText,
  composeAuthVerifyEmailCopy,
} from "@/lib/auth/auth-email-copy-shared";
import { resolveAuthEmailLocale } from "@/lib/auth/auth-email-locale";
import { lookupAuthEmailGreetingName } from "@/lib/auth/auth-email-recipient";
import { resolvePublicEmailAssetOrigin } from "@/lib/auth/email-provider-shared";
import {
  buildEmailVerificationUrl,
  consumedEmailVerificationIdentifier,
  VERIFY_TOKEN_TTL_MS,
} from "@/lib/auth/email-verification-shared";
import { withServiceDb } from "@/lib/db";
import { users, verificationTokens } from "@/lib/db/auth-schema";
import { resolveEmailLegalFooter } from "@/lib/email/email-legal-footer";
import {
  isResendConfigured,
  sendCaptainEmail,
} from "@/lib/email/resend-client";
import { logger } from "@/lib/logger";

export {
  buildEmailVerificationUrl,
  buildVerifyEmailPath,
  VERIFY_TOKEN_TTL_MS,
} from "@/lib/auth/email-verification-shared";

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createEmailVerificationToken(
  email: string,
): Promise<string> {
  const normalized = email.trim().toLowerCase();
  const token = randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + VERIFY_TOKEN_TTL_MS);

  await withServiceDb(async (db) => {
    await db
      .delete(verificationTokens)
      .where(eq(verificationTokens.identifier, normalized));

    await db.insert(verificationTokens).values({
      identifier: normalized,
      token: hashToken(token),
      expires,
    });
  });

  return token;
}

export async function sendEmailVerification(
  email: string,
  token: string,
): Promise<void> {
  const normalized = email.trim().toLowerCase();
  const localOrigin =
    process.env.NEXTAUTH_URL ?? process.env.AUTH_URL ?? "http://localhost:3003";
  const publicOrigin = resolvePublicEmailAssetOrigin({
    nextAuthUrl: process.env.NEXTAUTH_URL,
    authUrl: process.env.AUTH_URL,
  });
  const localVerifyUrl = buildEmailVerificationUrl(
    localOrigin,
    normalized,
    token,
  );

  if (process.env.NODE_ENV === "development") {
    logger.debug("auth.verify_email.dev", {
      email: normalized,
      verifyUrl: localVerifyUrl,
    });
  }

  if (isResendConfigured()) {
    const locale = await resolveAuthEmailLocale();
    const verifyUrl = withLocaleQueryParam(
      buildEmailVerificationUrl(publicOrigin, normalized, token),
      locale,
    );
    const includeNotesParagraph = await hasPendingNotesParagraph(normalized);
    const copy = composeAuthVerifyEmailCopy(locale, {
      includeNotesParagraph,
      email: normalized,
    });
    const greetingName = await lookupAuthEmailGreetingName(normalized);
    const greeting = greetingName
      ? authEmailGreeting(locale, greetingName)
      : "";
    const footer = await resolveEmailLegalFooter({ locale });
    const expiresText = copy.notesParagraph
      ? `${copy.notesParagraph}\n\n${copy.expiresHtml}`
      : copy.expiresHtml;
    const expiresHtml = copy.notesParagraph
      ? `${copy.notesParagraph}<br><br>${copy.expiresHtml}`
      : copy.expiresHtml;
    const result = await sendCaptainEmail({
      to: normalized,
      subject: copy.subject,
      text: buildAuthEmailText({
        greeting,
        intro: copy.introText,
        verifyUrl,
        ctaLabel: copy.ctaLabel,
        expires: expiresText,
        ignore: copy.ignoreHtml,
        legalFooterText: footer.text,
      }),
      html: buildAuthEmailHtml({
        assetOrigin: publicOrigin,
        headline: copy.headline,
        greeting,
        introHtml: copy.introHtml,
        ctaHtml: buildAuthCtaButtonHtml(verifyUrl, copy.ctaLabel),
        expiresHtml,
        ignoreHtml: copy.ignoreHtml,
        legalFooterHtml: footer.html,
      }),
    });
    if (!result.ok) {
      logger.error("auth.verify_email.send_failed", {
        email: normalized,
        error: result.error,
      });
      throw new Error(`Failed to send verification email: ${result.error}`);
    }
    logger.info("auth.verify_email.sent", { email: normalized });
    return;
  }

  if (process.env.NODE_ENV !== "development") {
    throw new Error("Email provider is not configured");
  }
}

type VerifyTokenOutcome = "confirmed" | "invalid";

/**
 * Confirm a signup verification token.
 * Consumed signup tokens are kept under a separate identifier so re-opening the
 * same link (or losing a concurrent claim race) still succeeds, while a wrong
 * token for an already-verified account stays indistinguishable from an unknown
 * email.
 * Idempotent for the same link after the account is verified (double-click /
 * Strict Mode race after the first request deleted the token).
 *
 * Concurrent GETs (email scanners + RSC + client fallback) claim the token via
 * delete-returning inside a transaction so claim + `emailVerified` update +
 * consumed marker are atomic — a concurrent loser blocks on the row lock, then
 * finds the committed marker and returns success.
 */
export async function verifyEmailToken(
  email: string,
  token: string,
): Promise<boolean> {
  const normalized = email.trim().toLowerCase();
  const hashed = hashToken(token);
  const now = new Date();
  const consumedIdentifier = consumedEmailVerificationIdentifier(normalized);

  const outcome = await withServiceDb(async (db) => {
    return db.transaction(async (tx): Promise<VerifyTokenOutcome> => {
      // Claim first: only one concurrent consumer wins the row (row lock until commit).
      const claimed = await tx
        .delete(verificationTokens)
        .where(
          and(
            eq(verificationTokens.identifier, normalized),
            eq(verificationTokens.token, hashed),
            gt(verificationTokens.expires, now),
          ),
        )
        .returning({ identifier: verificationTokens.identifier });

      if (claimed.length === 0) return "invalid";

      await tx
        .update(users)
        .set({ emailVerified: now, emailVerifiedByLink: true })
        .where(eq(users.email, normalized));

      // Drop any sibling tokens for this email (e.g. leftover magic-link rows).
      await tx
        .delete(verificationTokens)
        .where(eq(verificationTokens.identifier, normalized));

      await tx
        .delete(verificationTokens)
        .where(eq(verificationTokens.identifier, consumedIdentifier));
      await tx.insert(verificationTokens).values({
        identifier: consumedIdentifier,
        token: hashed,
        expires: new Date(now.getTime() + VERIFY_TOKEN_TTL_MS),
      });

      return "confirmed";
    });
  });

  if (outcome === "confirmed") {
    logger.info("auth.verify_email.confirmed", { email: normalized });
    const { recordAuthFunnelOutcomeFireAndForget } = await import(
      "@/lib/analytics/auth-funnel-outcomes"
    );
    recordAuthFunnelOutcomeFireAndForget("email_verified");
    await confirmNotesAfterVerifyLink(normalized);
    fireWelcomeE0AfterVerify(normalized);
    return true;
  }

  const alreadyConsumed = await withServiceDb(async (db) => {
    const [row] = await db
      .select({ identifier: verificationTokens.identifier })
      .from(verificationTokens)
      .where(
        and(
          eq(verificationTokens.identifier, consumedIdentifier),
          eq(verificationTokens.token, hashed),
          gt(verificationTokens.expires, now),
        ),
      )
      .limit(1);
    return Boolean(row);
  });

  if (alreadyConsumed) {
    logger.info("auth.verify_email.already_confirmed", { email: normalized });
    await markVerifiedByLink(normalized);
    await confirmNotesAfterVerifyLink(normalized);
    return true;
  }

  return false;
}

/** Idempotent. A consumed verification link is proof of a real click. */
async function markVerifiedByLink(email: string): Promise<void> {
  await withServiceDb(async (db) => {
    await db
      .update(users)
      .set({ emailVerifiedByLink: true })
      .where(eq(users.email, email));
  });
}

async function confirmNotesAfterVerifyLink(email: string): Promise<void> {
  try {
    const { confirmPendingNotesForVerifiedEmail } = await import(
      "@/lib/captain/comms/email-notes-consent"
    );
    await confirmPendingNotesForVerifiedEmail(email);
  } catch (error) {
    logger.error("auth.verify_email.notes_confirm_failed", {
      email,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * E0 welcome mail. Off unless `EMAIL_WELCOME_E0=1`. Fire-and-forget: never
 * throws and never delays the verify response.
 */
export function fireWelcomeE0AfterVerify(email: string): void {
  if (process.env.EMAIL_WELCOME_E0 !== "1") return;
  void import("@/lib/captain/comms/welcome-email")
    .then((mod) => mod.sendWelcomeE0AfterVerify(email))
    .catch((error: unknown) => {
      logger.warn("auth.verify_email.welcome_failed", {
        message: error instanceof Error ? error.message : String(error),
      });
    });
}

async function hasPendingNotesParagraph(email: string): Promise<boolean> {
  try {
    const { hasPendingProductNotesOptIn } = await import(
      "@/lib/captain/comms/email-notes-consent"
    );
    return await hasPendingProductNotesOptIn(email);
  } catch (error) {
    logger.error("auth.verify_email.notes_paragraph_lookup_failed", {
      email,
      error: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}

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
import {
  endUnprovenAccess,
  removeUnprovenPassword,
  unprovenWithPassword,
} from "@/lib/auth/email-link-account";
import { resolvePublicEmailAssetOrigin } from "@/lib/auth/email-provider-shared";
import {
  buildEmailVerificationUrl,
  consumedEmailVerificationIdentifier,
  VERIFY_TOKEN_TTL_MS,
} from "@/lib/auth/email-verification-shared";
import { verifyPasswordSafe } from "@/lib/auth/password";
import { invalidateUserTokenVersionCache } from "@/lib/auth/token-version";
import { withServiceDb } from "@/lib/db";
import { users, verificationTokens } from "@/lib/db/auth-schema";
import { resolveEmailLegalFooter } from "@/lib/email/email-legal-footer";
import {
  isResendConfigured,
  sendCaptainEmail,
} from "@/lib/email/resend-client";
import { logger } from "@/lib/logger";
import { scheduleServerAfter } from "@/lib/server-after";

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

export type EmailConfirmationOutcome =
  | "confirmed"
  | "password_required"
  | "wrong_password"
  | "invalid";

/** What the person who opened the link says about the account's password. */
export type EmailConfirmationProof = {
  password?: string;
  /** "I don't know the password": confirm the address and remove it. */
  withoutPassword?: boolean;
};

/**
 * Confirm a signup verification token.
 *
 * The link proves the mailbox, not who set the password: anyone can sign up
 * with, or change to, somebody else's address. So the password only survives
 * if the person at the link knows it. A missing or wrong one leaves the link
 * unspent.
 *
 * Consumed signup tokens are kept under a separate identifier so re-opening the
 * same link (or losing a concurrent claim race) still succeeds, while a wrong
 * token for an already-verified account stays indistinguishable from an unknown
 * email.
 * Idempotent for the same link after the account is verified (double-click /
 * Strict Mode race after the first request deleted the token).
 *
 * Concurrent requests queue on the token row. The loser finds it gone, then
 * the committed marker, and returns success.
 */
export async function verifyEmailToken(
  email: string,
  token: string,
  proof: EmailConfirmationProof = {},
): Promise<EmailConfirmationOutcome> {
  const normalized = email.trim().toLowerCase();
  const hashed = hashToken(token);
  const now = new Date();
  const consumedIdentifier = consumedEmailVerificationIdentifier(normalized);
  let passwordRemovedFrom: string | null = null;

  const outcome = await withServiceDb(async (db) => {
    return db.transaction(async (tx): Promise<EmailConfirmationOutcome> => {
      // Row lock until commit: only one concurrent request spends the token.
      const [held] = await tx
        .select({ identifier: verificationTokens.identifier })
        .from(verificationTokens)
        .where(
          and(
            eq(verificationTokens.identifier, normalized),
            eq(verificationTokens.token, hashed),
            gt(verificationTokens.expires, now),
          ),
        )
        .limit(1)
        .for("update");
      if (!held) return "invalid";

      if (!proof.withoutPassword) {
        const [unproven] = await tx
          .select({ passwordHash: users.passwordHash })
          .from(users)
          .where(unprovenWithPassword(normalized))
          .limit(1)
          .for("update");
        if (unproven && !proof.password) return "password_required";
        if (
          unproven &&
          !(await verifyPasswordSafe(
            proof.password ?? "",
            unproven.passwordHash,
          ))
        ) {
          return "wrong_password";
        }
      }

      await endUnprovenAccess(tx, normalized);
      if (proof.withoutPassword) {
        passwordRemovedFrom = await removeUnprovenPassword(tx, normalized);
      }
      await tx
        .update(users)
        .set({ emailVerified: now, emailVerifiedByLink: true })
        .where(eq(users.email, normalized));

      // This token and any sibling for this email (e.g. magic-link rows).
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

  if (passwordRemovedFrom) invalidateUserTokenVersionCache(passwordRemovedFrom);

  if (outcome === "confirmed") {
    logger.info("auth.verify_email.confirmed", {
      email: normalized,
      passwordRemoved: passwordRemovedFrom !== null,
    });
    const { recordAuthFunnelOutcomeFireAndForget } = await import(
      "@/lib/analytics/auth-funnel-outcomes"
    );
    recordAuthFunnelOutcomeFireAndForget("email_verified");
    // Whoever set the password also ticked that box. Not this person's consent.
    if (!proof.withoutPassword) await confirmNotesAfterVerifyLink(normalized);
    fireWelcomeE0AfterVerify(normalized);
    return "confirmed";
  }
  if (outcome !== "invalid") return outcome;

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
    if (!proof.withoutPassword) await confirmNotesAfterVerifyLink(normalized);
    return "confirmed";
  }

  return "invalid";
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
  scheduleServerAfter("auth.verify_email.welcome", async () => {
    const mod = await import("@/lib/captain/comms/welcome-email");
    await mod.sendWelcomeE0AfterVerify(email);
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

import { eq } from "drizzle-orm";

import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError, jsonOk } from "@/lib/auth/api-response";
import { parseAuthDomainBody } from "@/lib/auth/auth-request-body-shared";
import {
  BREACHED_PASSWORD_CODE,
  BREACHED_PASSWORD_MESSAGE,
} from "@/lib/auth/breached-password";
import { registerCaptainAccount } from "@/lib/auth/credentials";
import {
  createEmailVerificationToken,
  sendEmailVerification,
} from "@/lib/auth/email-verification";
import {
  buildVerifyEmailPath,
  isSafeDevVerifyPath,
  shouldExposeDevVerifyPath,
} from "@/lib/auth/email-verification-shared";
import { sendExistingAccountSignupNotice } from "@/lib/auth/existing-account-signup-email";
import { getPasswordPolicyError } from "@/lib/auth/password";
import {
  AuthRateLimitError,
  assertWithinAuthRateLimit,
  consumeAuthAttemptBudget,
  recordAuthAttempt,
  retryAfterMinutes,
} from "@/lib/auth/throttle";
import { assertTurnstileToken, TurnstileError } from "@/lib/auth/turnstile";
import { TURNSTILE_ACTIONS } from "@/lib/auth/turnstile-shared";
import { parseProductNotesConsentFlag } from "@/lib/captain/comms/email-notes-consent-shared";
import { withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { isSaaS, isSovereign } from "@/lib/deployment/mode";
import { resolveRegistrationEnabled } from "@/lib/deployment/registration";
import {
  householdInviteRegisterDecision,
  parseHouseholdInviteToken,
} from "@/lib/household/household-invite-auth-shared";
import { getInvitePreviewByToken } from "@/lib/household/invites";
import { resolveRequestAppLocale } from "@/lib/i18n/resolve-locale";
import { logger } from "@/lib/logger";
import { getClientIp } from "@/lib/request-ip";
import { registerSchema } from "@/lib/validations";

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);

  // Self-hosted (sovereign) installs have no public enrolment, whatever
  // REGISTRATION_ENABLED says and even with a household invite token. Answer
  // 404 before the body, rate limits or any lookup, so nothing is created and
  // the response does not say whether registration would be open.
  if (isSovereign()) {
    return jsonError("Not found", 404, { requestId });
  }

  const ip = getClientIp(request.headers) ?? "unknown";

  try {
    await assertWithinAuthRateLimit("register", ip);
  } catch (error) {
    if (error instanceof AuthRateLimitError) {
      logger.warn("auth.register.throttled", { ip, requestId });
      return jsonError(
        `Too many attempts. Try again in ${retryAfterMinutes(error)} minutes.`,
        429,
        { requestId, code: "RATE_LIMIT" },
      );
    }
    throw error;
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return jsonError("Invalid request", 400, { requestId });
  }

  // Domain schema is .strict(); strip turnstileToken (and future transport keys)
  // before parse — production always sends the token when Turnstile is configured.
  const parsedBody = parseAuthDomainBody(registerSchema, raw);
  if (!parsedBody.ok) {
    if (parsedBody.reason === "validation" && parsedBody.error) {
      logger.warn("auth.register.validation_failed", {
        ip,
        requestId,
        issues: parsedBody.error.issues.slice(0, 5).map((issue) => ({
          code: issue.code,
          path: issue.path,
          message: issue.message,
        })),
      });
    }
    return jsonError("Invalid request", 400, { requestId });
  }

  const body = parsedBody.data;

  const inviteToken = parseHouseholdInviteToken(
    parsedBody.householdInviteToken,
  );
  const preview = inviteToken
    ? await getInvitePreviewByToken(inviteToken)
    : null;
  const registrationEnabled = await resolveRegistrationEnabled();
  const gate = householdInviteRegisterDecision({
    registrationEnabled,
    preview,
    email: body.email,
  });
  if (gate.kind === "forbidden") {
    return jsonError("Registration disabled", 403, { requestId });
  }
  if (gate.kind === "mismatch") {
    return jsonError(
      "Use the email address this invitation was sent to.",
      400,
      { requestId, code: "INVITE_EMAIL_MISMATCH" },
    );
  }
  if (!registrationEnabled) {
    logger.info("auth.register.household_invite_bypass", { requestId });
  }

  try {
    await assertTurnstileToken({
      token: parsedBody.turnstileToken,
      action: TURNSTILE_ACTIONS.register,
      remoteip: ip === "unknown" ? null : ip,
    });
  } catch (error) {
    if (error instanceof TurnstileError) {
      logger.warn("auth.register.turnstile_failed", { ip, requestId });
      return jsonError(
        "Please complete the verification challenge and try again.",
        403,
        { requestId },
      );
    }
    throw error;
  }

  await recordAuthAttempt("register", ip);

  const policyError = getPasswordPolicyError(body.password, {
    email: body.email,
  });
  if (policyError) {
    return jsonError(policyError, 400, { requestId });
  }

  const requiresVerification = isSaaS();

  // Handoff, cookie, then this device's Accept-Language — same locale as the form.
  const notesLocale = await resolveRequestAppLocale();
  const locale = notesLocale;

  try {
    const user = await registerCaptainAccount({
      email: body.email,
      password: body.password,
      displayName: body.displayName,
      captainFocus: body.captainFocus,
      markEmailVerified: !requiresVerification,
      locale,
      householdInviteToken: inviteToken || undefined,
    });

    if (body.attribution) {
      const { persistSignupAttribution } = await import(
        "@/lib/captain/auth/signup-attribution"
      );
      await persistSignupAttribution(user.id, body.attribution);
    }

    if (!inviteToken && body.invitationCode) {
      const { attributeReferralSignup } = await import(
        "@/lib/captain/referral/referral"
      );
      await attributeReferralSignup(user.id, body.invitationCode);
    }

    // Count as soon as the account exists — email send failures still mean a signup.
    const { recordAuthFunnelOutcomeFireAndForget } = await import(
      "@/lib/analytics/auth-funnel-outcomes"
    );
    recordAuthFunnelOutcomeFireAndForget("signup_completed");
    // Non-SaaS (or mark-verified) path: no separate verify step.
    if (!requiresVerification) {
      recordAuthFunnelOutcomeFireAndForget("email_verified");
    }

    if (parseProductNotesConsentFlag(body.productNotesConsent)) {
      const { recordNotesOptIn } = await import(
        "@/lib/captain/comms/email-notes-consent"
      );
      const consentCtx = {
        ip,
        userAgent: request.headers.get("user-agent"),
        locale: notesLocale,
        clientCheckboxText: body.notesConsentText,
        clientTextKey: body.notesConsentTextKey,
      };
      try {
        await recordNotesOptIn(user.id, "signup", consentCtx);
      } catch (consentErr) {
        logger.error("auth.register.notes_consent_failed", {
          email: user.email,
          requestId,
          error:
            consentErr instanceof Error
              ? consentErr.message
              : String(consentErr),
        });
        try {
          await recordNotesOptIn(user.id, "signup", consentCtx);
        } catch (retryErr) {
          logger.error("auth.register.notes_consent_retry_failed", {
            email: user.email,
            requestId,
            error:
              retryErr instanceof Error ? retryErr.message : String(retryErr),
          });
        }
      }
    }

    let devVerifyPath: string | undefined;
    if (requiresVerification) {
      const token = await createEmailVerificationToken(user.email);
      if (shouldExposeDevVerifyPath()) {
        const candidate = buildVerifyEmailPath(user.email, { token });
        // Defense in depth — never ship a malformed path even in development.
        if (isSafeDevVerifyPath(candidate)) devVerifyPath = candidate;
      }
      try {
        await sendEmailVerification(user.email, token);
      } catch (err) {
        logger.error("auth.register.verify_email_failed", {
          email: user.email,
          requestId,
          error: err instanceof Error ? err.message : String(err),
        });
        return jsonError(
          "Account created but we could not send the verification email. Try again from the verify screen or contact support.",
          500,
          { requestId },
        );
      }
    }

    logger.info("auth.register.success", {
      email: user.email,
      requiresVerification,
      requestId,
    });

    return jsonOk(
      {
        ok: true,
        email: user.email,
        requiresVerification,
        // Development only — same token as the email link; not sent in production.
        ...(devVerifyPath ? { devVerifyPath } : {}),
      },
      requestId,
    );
  } catch (err) {
    const code = err instanceof Error ? err.message : "UNKNOWN";
    if (code === "EMAIL_EXISTS") {
      const email = body.email.trim().toLowerCase();
      logger.warn("auth.register.duplicate_email", {
        email,
        ip,
        requestId,
      });
      // Anti-enumeration: same success shape as a new signup.
      // Unverified accounts get a quiet verify re-issue so "sign up again"
      // after a lost inbox still works. Verified accounts get a sign-in notice.
      // Email send is not awaited so verified duplicates do not return faster
      // than unverified (timing side-channel).
      let devVerifyPath: string | undefined;
      if (isSaaS()) {
        try {
          const [existing] = await withServiceDb((db) =>
            db
              .select({
                id: users.id,
                emailVerified: users.emailVerified,
              })
              .from(users)
              .where(eq(users.email, email))
              .limit(1),
          );
          // A second signup must not write notes consent onto an account
          // this caller does not own. Verification re-issue stays.
          const withinSendBudget = existing
            ? await consumeAuthAttemptBudget("verification_email_send", email)
            : false;
          if (existing && !withinSendBudget) {
            logger.warn("auth.register.duplicate_send_throttled", {
              email,
              requestId,
            });
          } else if (existing && !existing.emailVerified) {
            const token = await createEmailVerificationToken(email);
            if (shouldExposeDevVerifyPath()) {
              const candidate = buildVerifyEmailPath(email, { token });
              if (isSafeDevVerifyPath(candidate)) devVerifyPath = candidate;
            }
            // Fire-and-forget: Resend RTT must not gate the response.
            void sendEmailVerification(email, token).catch((resendErr) => {
              logger.error("auth.register.duplicate_resend_failed", {
                email,
                requestId,
                error:
                  resendErr instanceof Error
                    ? resendErr.message
                    : String(resendErr),
              });
            });
          } else if (existing) {
            // Verified tenant — do not mint a verify token. Same HTTP shape;
            // inbox tells them to sign in (anti-enumeration).
            void sendExistingAccountSignupNotice(email).catch((noticeErr) => {
              logger.error("auth.register.duplicate_existing_notice_failed", {
                email,
                requestId,
                error:
                  noticeErr instanceof Error
                    ? noticeErr.message
                    : String(noticeErr),
              });
            });
          }
        } catch (resendErr) {
          logger.error("auth.register.duplicate_resend_failed", {
            email,
            requestId,
            error:
              resendErr instanceof Error
                ? resendErr.message
                : String(resendErr),
          });
        }
      }
      return jsonOk(
        {
          ok: true,
          email,
          requiresVerification: isSaaS(),
          ...(devVerifyPath ? { devVerifyPath } : {}),
        },
        requestId,
      );
    }
    if (code === BREACHED_PASSWORD_CODE) {
      return jsonError(BREACHED_PASSWORD_MESSAGE, 400, {
        requestId,
        code: BREACHED_PASSWORD_CODE,
      });
    }
    if (code === "WEAK_PASSWORD") {
      return jsonError(
        getPasswordPolicyError(body.password, { email: body.email }) ??
          "Password does not meet the requirements.",
        400,
        { requestId },
      );
    }
    logger.error("auth.register.failed", {
      email: body.email,
      code,
      requestId,
    });
    const { recordAuthFunnelOutcomeFireAndForget } = await import(
      "@/lib/analytics/auth-funnel-outcomes"
    );
    recordAuthFunnelOutcomeFireAndForget("signup_failed");
    return jsonError("Registration failed", 500, { requestId });
  }
}

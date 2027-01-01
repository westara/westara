import { DrizzleAdapter } from "@auth/drizzle-adapter";
import { eq } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import EmailProvider from "next-auth/providers/email";
import {
  applyAuthMailAddress,
  authEmailGreeting,
  authMagicLinkEmailCopy,
  buildAuthCtaButtonHtml,
  buildAuthEmailHtml,
  buildAuthEmailText,
} from "@/lib/auth/auth-email-copy-shared";
import { resolveAuthEmailLocale } from "@/lib/auth/auth-email-locale";
import { lookupAuthEmailRecipient } from "@/lib/auth/auth-email-recipient";
import {
  peekAuthEmailLink,
  setAuthFlowError,
} from "@/lib/auth/auth-request-context";
import { shouldRunSignInSideEffects } from "@/lib/auth/auth-signin-side-effects-shared";
import { bootstrapNewCaptainAccount } from "@/lib/auth/bootstrap-new-captain-account";
import { CAPTAIN_SESSION_JWT_MAX_AGE_SEC } from "@/lib/auth/captain-session-shared";
import { verifyCaptainCredentials } from "@/lib/auth/credentials";
import { emailCodeForLetter } from "@/lib/auth/email-code-letter";
import {
  dropUnprovenPassword,
  invitationCodeFromEmailLink,
} from "@/lib/auth/email-link-account";
import {
  emailLinkPurpose,
  serializeEmailLinkSignup,
} from "@/lib/auth/email-link-handoff-shared";
import { emailMagicLinkRegisterGate } from "@/lib/auth/email-magic-link-register-gate-shared";
import {
  equalizeMagicLinkNeutralTiming,
  magicLinkSignInFromOutcome,
  nextAuthApiBase,
  resolveEmailVerificationRequest,
} from "@/lib/auth/email-magic-link-request-shared";
import {
  resolvePublicEmailAssetOrigin,
  shouldBypassOutboundEmailForE2e,
} from "@/lib/auth/email-provider-shared";
import { fireWelcomeE0AfterVerify } from "@/lib/auth/email-verification";
import { normalizeSignInEmail } from "@/lib/auth/email-verification-shared";
import { EMAIL_LINK_SENT_REDIRECT } from "@/lib/auth/forgot-password-shared";
import { touchUserLastSeen } from "@/lib/auth/last-seen";
import { buildMagicLinkConfirmUrl } from "@/lib/auth/magic-link";
import {
  readEmailLinkCallbackPath,
  readNextAuthCallbackPath,
} from "@/lib/auth/nextauth-callback-cookie";
import {
  OAUTH_ATTRIBUTION_COOKIE,
  parseOauthAttributionCookieValue,
} from "@/lib/auth/oauth-attribution-cookie-shared";
import { oauthExplicitLinkCallbackAction } from "@/lib/auth/oauth-explicit-link-callback-shared";
import {
  linkOauthAccountToUser,
  wrapAuthAdapterLinkAccount,
} from "@/lib/auth/oauth-link-account";
import { keepNameFromLinkedProvider } from "@/lib/auth/oauth-linked-name";
import { buildSocialAuthProviders } from "@/lib/auth/oauth-providers";
import {
  evaluateOauthSignIn,
  OAUTH_LINK_INTENT_COOKIE,
} from "@/lib/auth/oauth-sign-in-policy";
import { buildPasskeyProvider } from "@/lib/auth/passkey-provider";
import { PASSKEY_PROVIDER_ID } from "@/lib/auth/passkey-shared";
import {
  sessionSignInClaimsFromToken,
  signInClaimsFromAccount,
} from "@/lib/auth/password-session-strength-shared";
import {
  sovereignBlocksAuthProvider,
  wrapAuthAdapterSovereignCreateUser,
} from "@/lib/auth/sovereign-account-gate";
import {
  AuthRateLimitError,
  clearAuthAttempts,
  consumeAuthAttemptBudget,
  consumeAuthRateLimit,
} from "@/lib/auth/throttle";
import {
  getLiveUserTokenVersion,
  getUserTokenVersion,
  normalizeJwtTokenVersion,
} from "@/lib/auth/token-version";
import {
  assertTurnstileToken,
  consumeTurnstilePassCookie,
  TurnstileError,
} from "@/lib/auth/turnstile";
import { TURNSTILE_ACTIONS } from "@/lib/auth/turnstile-shared";
import { deleteOutstandingEmailCodes } from "@/lib/auth/verification-token-cleanup";
import { displayNameFromSessionUpdate } from "@/lib/captain/profile/display-name-chrome-shared";
import { ensureCaptainProfileShellSafe } from "@/lib/captain/profile/ensure-captain-profile";
import { givenDisplayName } from "@/lib/captain/profile/placeholder-name-shared";
import { withServiceDb } from "@/lib/db";
import { getAuthDb } from "@/lib/db/auth-db";
import {
  accountsAuth,
  sessions,
  users,
  verificationTokens,
} from "@/lib/db/auth-schema";
import { isSaaS } from "@/lib/deployment/mode";
import { resolveRegistrationEnabled } from "@/lib/deployment/registration";
import { resolveEmailLegalFooter } from "@/lib/email/email-legal-footer";
import {
  isResendConfigured,
  sendCaptainEmail,
} from "@/lib/email/resend-client";
import { authSecret, secureAuthCookiesEnabled } from "@/lib/env";
import { householdInviteTokenFromCallback } from "@/lib/household/household-invite-auth-shared";
import { getInvitePreviewByToken } from "@/lib/household/invites";
import { toCaptainUiLocale } from "@/lib/i18n/app-request-locale-shared";
import { logger } from "@/lib/logger";
import { getClientIp } from "@/lib/request-ip";
import { scheduleServerAfter } from "@/lib/server-after";

/**
 * Lazy NextAuth config — never call getAuthDb()/authSecret() at module import time.
 * Eager adapter init made `next build` page-data collection fail when DATABASE_URL
 * was unavailable or invalid for neon() (e.g. after captain_app env rotation).
 */
let authOptionsSingleton: NextAuthOptions | undefined;

export function getAuthOptions(): NextAuthOptions {
  if (!authOptionsSingleton) {
    authOptionsSingleton = buildAuthOptions();
  }
  return authOptionsSingleton;
}

/** Compatible export; property access triggers lazy init (not at import). */
export const authOptions: NextAuthOptions = new Proxy({} as NextAuthOptions, {
  get(_target, prop, receiver) {
    const value = Reflect.get(getAuthOptions(), prop, receiver);
    return typeof value === "function"
      ? (value as (...args: unknown[]) => unknown).bind(getAuthOptions())
      : value;
  },
  set(_target, prop, value, receiver) {
    return Reflect.set(getAuthOptions(), prop, value, receiver);
  },
  has(_target, prop) {
    return Reflect.has(getAuthOptions(), prop);
  },
  ownKeys() {
    return Reflect.ownKeys(getAuthOptions());
  },
  getOwnPropertyDescriptor(_target, prop) {
    const desc = Object.getOwnPropertyDescriptor(getAuthOptions(), prop);
    if (desc) {
      // Proxy invariants require configurable descriptors.
      return { ...desc, configurable: true };
    }
    return undefined;
  },
});

function buildAuthOptions(): NextAuthOptions {
  const useSecureCookies = secureAuthCookiesEnabled();
  const cookiePrefix = useSecureCookies ? "__Secure-" : "";
  const oauthFlowCookie = {
    httpOnly: true,
    sameSite: (useSecureCookies ? "none" : "lax") as "lax" | "none",
    path: "/",
    secure: useSecureCookies,
    maxAge: 60 * 15,
  };
  return {
    secret: authSecret(),
    useSecureCookies,
    cookies: {
      pkceCodeVerifier: {
        name: `${cookiePrefix}next-auth.pkce.code_verifier`,
        options: oauthFlowCookie,
      },
      state: {
        name: `${cookiePrefix}next-auth.state`,
        options: oauthFlowCookie,
      },
      nonce: {
        name: `${cookiePrefix}next-auth.nonce`,
        options: {
          httpOnly: true,
          sameSite: oauthFlowCookie.sameSite,
          path: "/",
          secure: useSecureCookies,
        },
      },
      callbackUrl: {
        name: `${cookiePrefix}next-auth.callback-url`,
        options: {
          httpOnly: true,
          sameSite: oauthFlowCookie.sameSite,
          path: "/",
          secure: useSecureCookies,
        },
      },
    },
    // pnpm can install two drizzle-orm peer graphs (with vs without
    // @opentelemetry/api via react-doctor → Sentry). AuthDb and the adapter's
    // SqlFlavorOptions then fail assignability even though runtime is one DB.
    adapter: wrapAuthAdapterSovereignCreateUser(
      wrapAuthAdapterLinkAccount(
        DrizzleAdapter(getAuthDb() as Parameters<typeof DrizzleAdapter>[0], {
          usersTable: users,
          accountsTable: accountsAuth,
          sessionsTable: sessions,
          verificationTokensTable: verificationTokens,
        }),
      ),
    ),
    // JWT sessions: next-auth middleware decodes JWT cookies only (not DB session tokens).
    session: { strategy: "jwt", maxAge: CAPTAIN_SESSION_JWT_MAX_AGE_SEC },
    pages: {
      signIn: "/login",
      verifyRequest: EMAIL_LINK_SENT_REDIRECT,
      error: "/login",
    },
    providers: [
      CredentialsProvider({
        id: "credentials",
        name: "Email and password",
        credentials: {
          email: { label: "Email", type: "email" },
          password: { label: "Password", type: "password" },
          turnstileToken: { label: "Turnstile", type: "text" },
        },
        async authorize(credentials, req) {
          const email = credentials?.email;
          const password = credentials?.password;
          if (typeof email !== "string" || typeof password !== "string") {
            return null;
          }

          const normalizedEmail = email.trim().toLowerCase();
          const ip = getClientIp(req?.headers) ?? "unknown";
          const throttleKey = `${normalizedEmail}|${ip}`;

          try {
            await assertTurnstileToken({
              token: credentials?.turnstileToken,
              action: TURNSTILE_ACTIONS.login,
              remoteip: ip === "unknown" ? null : ip,
            });
          } catch (error) {
            if (error instanceof TurnstileError) {
              logger.warn("auth.login.turnstile_failed", {
                email: normalizedEmail,
                ip,
              });
              throw new Error("TURNSTILE_FAILED");
            }
            throw error;
          }

          // Counted before the try: many at once must not pass. One after the
          // other, so a refused address adds nothing to the account's counter
          // and cannot lock its owner out.
          try {
            await consumeAuthRateLimit("login", throttleKey);
            await consumeAuthRateLimit("login_account", normalizedEmail);
          } catch (error) {
            if (error instanceof AuthRateLimitError) {
              logger.warn("auth.login.throttled", {
                email: normalizedEmail,
                ip,
              });
              // Surfaced to the client as a distinct, friendlier message than
              // "invalid credentials" (see login-screen error map).
              throw new Error("RATE_LIMITED");
            }
            throw error;
          }

          const user = await verifyCaptainCredentials(
            normalizedEmail,
            password,
          );
          if (!user) {
            logger.info("auth.login.failed", { email: normalizedEmail, ip });
            // Bad password only — not rate-limit / Turnstile / unverified.
            const { recordAuthFunnelOutcomeFireAndForget } = await import(
              "@/lib/analytics/auth-funnel-outcomes"
            );
            recordAuthFunnelOutcomeFireAndForget("login_failed");
            return null;
          }

          // The password is right, also where the address is not confirmed yet.
          await Promise.all([
            clearAuthAttempts("login", throttleKey),
            clearAuthAttempts("login_account", normalizedEmail),
          ]);

          if (isSaaS() && !user.emailVerified) {
            logger.info("auth.login.unverified", {
              email: normalizedEmail,
              ip,
            });
            throw new Error("EMAIL_NOT_VERIFIED");
          }

          logger.info("auth.login.success", {
            userId: user.id,
            email: normalizedEmail,
          });
          // login_success is recorded once in events.signIn (credentials + magic link).

          return {
            id: user.id,
            email: user.email,
            name: user.name,
          };
        },
      }),
      // maxAge stays the NextAuth Email default: 24 hours. Do not shorten it.
      EmailProvider({
        from: process.env.EMAIL_FROM ?? "Westara <onboarding@resend.dev>",
        normalizeIdentifier: normalizeSignInEmail,
        async sendVerificationRequest({ identifier, url }) {
          // Self-hosted: no outbound email and no magic links. The signIn
          // callback already refuses; this is the last line before a send.
          if (sovereignBlocksAuthProvider("email")) {
            setAuthFlowError("EmailSignin");
            throw new Error("Email sign-in is not available on this server");
          }
          if (!url.startsWith("http://") && !url.startsWith("https://")) {
            setAuthFlowError("Configuration");
            throw new Error(
              `Invalid magic link base URL (${url}). Set NEXTAUTH_URL=http://localhost:3003 in .env.local`,
            );
          }

          // Turnstile and the per-email / per-IP budgets already ran in the
          // signIn callback, before the closed-registration gate. Do not
          // consume them again here: the pass cookie is one-shot, and a
          // second budget hit would throttle real sends early.

          // Email clients (iCloud, Outlook) prefetch direct callback URLs and burn
          // one-time tokens. Link to a confirm page; only the button hits the callback.
          // The recipient lookup only shapes the letter. The screen shows the
          // same "check your inbox" for a known and an unknown address.
          const recipient = await lookupAuthEmailRecipient(identifier);
          const purpose = emailLinkPurpose({
            accountExists: recipient.exists,
            linkUrl: url,
          });
          const signup = peekAuthEmailLink()?.signup;
          const locale = await resolveAuthEmailLocale();
          const confirmUrl = buildMagicLinkConfirmUrl(url, {
            locale,
            ...(purpose === "sign-up"
              ? {
                  newAccount: true,
                  signup: signup ? serializeEmailLinkSignup(signup) : "",
                }
              : {}),
          });

          if (process.env.NODE_ENV === "development") {
            logger.debug("auth.magic_link.dev", { email: identifier });
          }

          if (isResendConfigured()) {
            const copy = authMagicLinkEmailCopy(locale, purpose);
            const introHtml = applyAuthMailAddress(
              copy.introHtml,
              identifier,
              "html",
            );
            const introText = applyAuthMailAddress(
              copy.introHtml,
              identifier,
              "text",
            );
            const greeting = recipient.name
              ? authEmailGreeting(locale, recipient.name)
              : "";
            const footer = await resolveEmailLegalFooter({ locale });
            const assetOrigin = resolvePublicEmailAssetOrigin({
              nextAuthUrl: process.env.NEXTAUTH_URL,
              authUrl: process.env.AUTH_URL,
            });
            const code = await emailCodeForLetter(identifier, locale);
            const result = await sendCaptainEmail({
              from: process.env.EMAIL_FROM ?? "onboarding@resend.dev",
              to: identifier,
              subject: copy.subject,
              text: buildAuthEmailText({
                greeting,
                intro: introText,
                verifyUrl: confirmUrl,
                ctaLabel: copy.ctaLabel,
                expires: copy.expiresHtml,
                code,
                ignore: copy.ignoreHtml,
                legalFooterText: footer.text,
              }),
              html: buildAuthEmailHtml({
                assetOrigin,
                headline: copy.headline,
                greeting,
                introHtml,
                ctaHtml: buildAuthCtaButtonHtml(confirmUrl, copy.ctaLabel),
                expiresHtml: copy.expiresHtml,
                ignoreHtml: copy.ignoreHtml,
                code,
                legalFooterHtml: footer.html,
              }),
            });
            if (!result.ok) {
              logger.error("auth.magic_link.send_failed", {
                email: identifier,
                error: result.error,
              });
              setAuthFlowError("EmailSignin");
              throw new Error("Failed to send sign-in email");
            }
            logger.info("auth.magic_link.sent", {
              email: identifier,
              purpose,
            });
            return;
          }

          if (shouldBypassOutboundEmailForE2e(identifier)) {
            logger.info("auth.magic_link.e2e_bypass", {
              email: identifier,
              purpose,
            });
            return;
          }

          if (process.env.NODE_ENV !== "development") {
            setAuthFlowError("EmailSignin");
            throw new Error("Email provider is not configured");
          }
        },
      }),
      buildPasskeyProvider(),
      ...buildSocialAuthProviders(),
    ],
    events: {
      async linkAccount({ user, profile }) {
        // Also runs for a new account, which has its name already.
        if (user.id) await keepNameFromLinkedProvider(user.id, profile.name);
      },
      async createUser({ user }) {
        if (!user.id) return;
        const emailLink = peekAuthEmailLink();
        const locale = toCaptainUiLocale(await resolveAuthEmailLocale());
        try {
          const { hasLivePendingHouseholdInviteForEmail } = await import(
            "@/lib/household/invites"
          );
          const skipSignupTrial = user.email
            ? await hasLivePendingHouseholdInviteForEmail(user.email).catch(
                () => false,
              )
            : false;
          await bootstrapNewCaptainAccount(user.id, {
            email: user.email,
            displayName: user.name ?? "",
            locale,
            markEmailVerified: true,
            skipSignupTrial,
          });
        } catch (error) {
          logger.error("auth.create_user.bootstrap_failed", {
            userId: user.id,
            error: error instanceof Error ? error.message : String(error),
          });
        }

        try {
          const store = await cookies();
          const attribution =
            emailLink?.signup?.attribution ??
            parseOauthAttributionCookieValue(
              store.get(OAUTH_ATTRIBUTION_COOKIE)?.value,
            );
          if (attribution && user.id) {
            const { persistSignupAttribution } = await import(
              "@/lib/captain/auth/signup-attribution"
            );
            await persistSignupAttribution(user.id, attribution);
            store.delete(OAUTH_ATTRIBUTION_COOKIE);
          }
        } catch (error) {
          logger.error("auth.create_user.attribution_failed", {
            userId: user.id,
            error: error instanceof Error ? error.message : String(error),
          });
        }

        try {
          const { attributeReferralFromAuthCookies, attributeReferralSignup } =
            await import("@/lib/captain/referral/referral");
          const invitationCode = invitationCodeFromEmailLink(emailLink);
          if (invitationCode) {
            await attributeReferralSignup(user.id, invitationCode);
          } else {
            await attributeReferralFromAuthCookies(user.id);
          }
        } catch (error) {
          logger.error("auth.create_user.referral_failed", {
            userId: user.id,
            error: error instanceof Error ? error.message : String(error),
          });
        }

        try {
          const { recordAuthFunnelOutcomeFireAndForget } = await import(
            "@/lib/analytics/auth-funnel-outcomes"
          );
          recordAuthFunnelOutcomeFireAndForget("signup_completed");
          recordAuthFunnelOutcomeFireAndForget("email_verified");
        } catch (error) {
          logger.error("auth.create_user.funnel_failed", {
            userId: user.id,
            error: error instanceof Error ? error.message : String(error),
          });
        }

        // Opening the link confirmed the address, as the verify mail does.
        if (emailLink && user.email) fireWelcomeE0AfterVerify(user.email);
      },
      /**
       * Single success counter for all providers (credentials + email magic link).
       * Do not also count in authorize() or we double-count password logins.
       */
      async signIn({ user }) {
        if (!user?.id) return;
        const { recordAuthFunnelOutcomeFireAndForget } = await import(
          "@/lib/analytics/auth-funnel-outcomes"
        );
        recordAuthFunnelOutcomeFireAndForget("login_success");
      },
      /**
       * NextAuth calls this with the JWT before it clears the cookie.
       * Revoke this sid only. Do not bump token_version (that signs out
       * every device). Swallow errors so the cookie still clears.
       */
      async signOut(message) {
        const token = "token" in message ? message.token : null;
        const { signOutSessionToRevoke } = await import(
          "@/lib/auth/captain-session-shared"
        );
        const target = signOutSessionToRevoke(token);
        if (!target) return;
        try {
          const { revokeCaptainSessionOnSignOut } = await import(
            "@/lib/auth/captain-sessions"
          );
          await revokeCaptainSessionOnSignOut(target.userId, target.sid);
        } catch (error) {
          logger.error("auth.sign_out.session_revoke_failed", {
            userId: target.userId,
            message: error instanceof Error ? error.message : String(error),
          });
        }
      },
    },
    callbacks: {
      async signIn({ user, account, profile, email }) {
        const provider = account?.provider;
        // Self-hosted: password or passkey only. A magic link could create a
        // user (and would need email), so refuse it before any lookup.
        if (account && sovereignBlocksAuthProvider(provider)) {
          logger.warn("auth.sign_in.sovereign_provider_blocked", { provider });
          return false;
        }
        if (account && (provider === "google" || provider === "apple")) {
          const decision = await evaluateOauthSignIn({
            provider,
            providerAccountId: account.providerAccountId,
            email: user?.email ?? null,
            profile: profile as Record<string, unknown> | undefined,
          });
          const callbackPath = await readNextAuthCallbackPath();
          const action = oauthExplicitLinkCallbackAction(decision);
          if (action === "deny" || decision.kind === "deny") {
            const code =
              decision.kind === "deny"
                ? decision.code
                : "OAUTH_LINK_REQUIRES_INTENT";
            const params = new URLSearchParams({ error: code });
            if (callbackPath) params.set("callbackUrl", callbackPath);
            return `/login?${params.toString()}`;
          }
          if (action === "adapter_link_redirect" && decision.attachUserId) {
            try {
              await linkOauthAccountToUser({
                userId: decision.attachUserId,
                provider: account.provider,
                providerAccountId: account.providerAccountId,
                type: account.type,
              });
              await keepNameFromLinkedProvider(
                decision.attachUserId,
                user?.name,
              );
            } catch {
              const params = new URLSearchParams({
                error: "OAUTH_ACCOUNT_NOT_LINKED",
              });
              if (callbackPath) params.set("callbackUrl", callbackPath);
              return `/login?${params.toString()}`;
            }
            const store = await cookies();
            store.delete(OAUTH_LINK_INTENT_COOKIE);
            return callbackPath || "/settings/profile";
          }
          if (decision.reason === "explicit_link") {
            const store = await cookies();
            store.delete(OAUTH_LINK_INTENT_COOKIE);
          }
        }

        if (provider === "email") {
          const identifier =
            (typeof user?.email === "string" && user.email) ||
            (typeof user?.id === "string" && user.id.includes("@")
              ? user.id
              : "");
          const normalized = identifier.trim().toLowerCase();
          if (normalized) {
            const loadEmailGate = async () => {
              const [existing, callbackPath, registrationEnabled] =
                await Promise.all([
                  withServiceDb(async (db) => {
                    const [row] = await db
                      .select({ id: users.id })
                      .from(users)
                      .where(eq(users.email, normalized))
                      .limit(1);
                    return row ?? null;
                  }),
                  readEmailLinkCallbackPath(),
                  resolveRegistrationEnabled(),
                ]);
              const inviteToken =
                householdInviteTokenFromCallback(callbackPath);
              const preview = inviteToken
                ? await getInvitePreviewByToken(inviteToken)
                : null;
              const gate = emailMagicLinkRegisterGate({
                existingUser: Boolean(existing),
                registrationEnabled,
                preview: preview
                  ? { email: preview.email, expired: preview.expired }
                  : null,
                email: normalized,
              });
              return { gate, callbackPath };
            };

            if (email?.verificationRequest) {
              const startedAt = Date.now();
              // Same Turnstile failure for every address, before any lookup
              // or budget, so a bot cannot burn the budget or enumerate.
              try {
                await consumeTurnstilePassCookie(TURNSTILE_ACTIONS.magicLink);
              } catch (error) {
                if (error instanceof TurnstileError) {
                  logger.warn("auth.magic_link.turnstile_failed", {
                    email: normalized,
                  });
                  setAuthFlowError("TURNSTILE_FAILED");
                  throw new Error("TURNSTILE_FAILED");
                }
                throw error;
              }

              // Both counters move even when one is already spent. Over
              // budget returns the same verify-request JSON url as a send,
              // and does not load the gate (that lookup is the existence check).
              const emailBudgetOk = await consumeAuthAttemptBudget(
                "magic_link",
                normalized,
              );
              let clientIp = "unknown";
              let requestHeaders:
                | Awaited<ReturnType<typeof headers>>
                | undefined;
              try {
                requestHeaders = await headers();
                clientIp = getClientIp(requestHeaders) ?? "unknown";
              } catch {
                clientIp = "unknown";
              }
              const ipBudgetOk = await consumeAuthAttemptBudget(
                "magic_link_ip",
                clientIp,
              );
              const outcome = await resolveEmailVerificationRequest({
                emailBudgetOk,
                ipBudgetOk,
                loadGate: async () => (await loadEmailGate()).gate.ok,
              });
              const decided = magicLinkSignInFromOutcome({
                outcome,
                authBase: nextAuthApiBase({
                  nextAuthUrl: process.env.NEXTAUTH_URL,
                  vercel: process.env.VERCEL,
                  authTrustHost: process.env.AUTH_TRUST_HOST,
                  forwardedHost:
                    requestHeaders?.get("x-forwarded-host") ??
                    requestHeaders?.get("host"),
                  forwardedProto: requestHeaders?.get("x-forwarded-proto"),
                }),
              });
              if (!decided.mail) {
                if (!emailBudgetOk || !ipBudgetOk) {
                  logger.warn("auth.magic_link.throttled", {
                    email: normalized,
                  });
                }
                // Same JSON url as a send. Do not call the mailer. Pad so
                // this branch is not instant next to token creation.
                await equalizeMagicLinkNeutralTiming({ startedAt });
                return decided.signInReturn;
              }
            } else {
              const { gate, callbackPath } = await loadEmailGate();
              if (!gate.ok) {
                const params = new URLSearchParams({ error: gate.code });
                if (callbackPath) params.set("callbackUrl", callbackPath);
                return `/login?${params.toString()}`;
              }
              // The token was just consumed: this is the mailbox owner.
              await dropUnprovenPassword(normalized);
              await withServiceDb((db) =>
                deleteOutstandingEmailCodes(db, normalized),
              );
            }
          }
        }

        const userId = user?.id;
        // Email provider invokes this while sending the link
        // (`verificationRequest`), sometimes with stub `user.id` = email.
        if (
          !userId ||
          !shouldRunSignInSideEffects({
            userId,
            verificationRequest: email?.verificationRequest,
          })
        ) {
          return true;
        }
        // Backfill shells for legacy sessions created before profile bootstrap
        // (or when createUser event failed) so first-run routes never 500.
        await ensureCaptainProfileShellSafe(userId, {
          displayName: user?.name ?? "",
        });
        scheduleServerAfter("auth.touch_user_last_seen", () =>
          touchUserLastSeen(userId),
        );
        return true;
      },
      async jwt({ token, user, account, trigger, session }) {
        if (user?.id) {
          token.sub = user.id;
          const signInClaims = signInClaimsFromAccount(account, Date.now());
          if (signInClaims) {
            token.signInProvider = signInClaims.signInProvider;
            token.signInAt = signInClaims.signInAt;
          }
          token.staffMfaVerified = false;
          const [tokenVersion, twoFactorResult] = await Promise.all([
            getUserTokenVersion(user.id),
            (async () => {
              try {
                const { isCaptainTwoFactorEnabled } = await import(
                  "@/lib/auth/two-factor"
                );
                return await isCaptainTwoFactorEnabled(user.id);
              } catch (error) {
                logger.error("auth.two_factor_status_failed", {
                  userId: user.id,
                  message:
                    error instanceof Error ? error.message : String(error),
                });
                return "unknown" as const;
              }
            })(),
          ]);
          token.tokenVersion = tokenVersion;
          const { captainTwoFactorJwtClaimsFromStatus } = await import(
            "@/lib/auth/two-factor-shared"
          );
          const claims = captainTwoFactorJwtClaimsFromStatus(
            twoFactorResult,
            account?.provider === PASSKEY_PROVIDER_ID,
          );
          token.twoFactorEnabled = claims.twoFactorEnabled;
          token.twoFactorSatisfied = claims.twoFactorSatisfied;
          // New sid on sign-in only. 2FA `session.update` does not set user.id,
          // so it keeps the sid from this sign-in. Preview/demo and a failed
          // insert leave sid unset; those JWTs stay valid like pre-release tokens.
          const { attachCaptainSessionOnSignIn } = await import(
            "@/lib/auth/captain-sessions"
          );
          await attachCaptainSessionOnSignIn(token, user.id);
        }
        // Apple only sends name on first authorize; later callbacks omit it.
        if (typeof user?.name === "string" && user.name.trim()) {
          token.name = user.name.trim();
        }
        if (trigger === "update" && session?.staffMfaVerified === true) {
          // Client cannot self-assert MFA. Require a short-lived HMAC grant
          // (bound to enabledAt + tokenVersion, single-use jti) from TOTP verify.
          const grant =
            typeof session.staffMfaGrant === "string"
              ? session.staffMfaGrant
              : "";
          const sub = typeof token.sub === "string" ? token.sub : "";
          if (sub && grant) {
            const { consumeStaffMfaSessionGrant } = await import(
              "@/lib/ops/staff-mfa-session-grant-server"
            );
            const tv =
              typeof token.tokenVersion === "number"
                ? token.tokenVersion
                : undefined;
            const ok = await consumeStaffMfaSessionGrant({
              grant,
              userId: sub,
              tokenVersion: tv,
            });
            if (ok) {
              token.staffMfaVerified = true;
            } else {
              logger.warn("auth.staff_mfa_grant_rejected", {
                userId: sub,
                reason: "invalid_expired_or_replay",
              });
            }
          } else if (sub) {
            logger.warn("auth.staff_mfa_grant_rejected", {
              userId: sub,
              reason: "missing_grant",
            });
          }
        } else if (
          trigger === "update" &&
          session?.staffMfaVerified === false
        ) {
          token.staffMfaVerified = false;
        }
        if (trigger === "update" && session?.twoFactorSatisfied === true) {
          const grant =
            typeof session.twoFactorGrant === "string"
              ? session.twoFactorGrant
              : "";
          const twoFactorSub = typeof token.sub === "string" ? token.sub : "";
          if (twoFactorSub && grant) {
            const { consumeCaptainTwoFactorSessionGrant } = await import(
              "@/lib/auth/two-factor-session-grant-server"
            );
            const ok = await consumeCaptainTwoFactorSessionGrant({
              grant,
              userId: twoFactorSub,
              // Enable bumps tokenVersion before mint; JWT still has the old
              // version. Bind to live claims inside consume, not this cookie.
              tokenVersion: undefined,
            });
            if (ok) {
              token.twoFactorEnabled = true;
              token.twoFactorSatisfied = true;
              token.tokenVersion = await getLiveUserTokenVersion(twoFactorSub);
            } else {
              logger.warn("auth.two_factor_grant_rejected", {
                userId: twoFactorSub,
                reason: "invalid_expired_or_replay",
              });
            }
          } else if (twoFactorSub) {
            logger.warn("auth.two_factor_grant_rejected", {
              userId: twoFactorSub,
              reason: "missing_grant",
            });
          }
        }
        // Profile identity save: client calls session.update({ name }) so
        // surfaces that still read session.user.name (AI pages) stay in sync.
        if (trigger === "update") {
          const nextName = displayNameFromSessionUpdate(session);
          if (nextName) token.name = nextName;
        }
        // Subsequent requests: reject a revoked or unknown sid. Tokens with
        // no sid (issued before this release, or preview/demo) stay valid
        // until they expire or token_version bumps.
        if (!user?.id) {
          const { enforceCaptainSessionJwt } = await import(
            "@/lib/auth/captain-sessions"
          );
          await enforceCaptainSessionJwt(token);
        }
        // users.image holds the avatar as a data URL (up to 96k chars). NextAuth
        // copies it into `picture` on OAuth/email sign-in; in the JWT cookie it
        // overflows Vercel's 32 KB Cookie header (494). Nothing reads it: the
        // avatar loads via /api/settings/profile/avatar.
        delete token.picture;
        return token;
      },
      async session({ session, token }) {
        if (token.sidRejected || !token.sub) {
          if (session.user) session.user.id = "";
          return session;
        }
        if (session.user && token.sub) {
          session.user.id = token.sub;
          // The "no name yet" marker is not a name to show or to address.
          session.user.name = givenDisplayName(token.name) || null;
        }
        session.tokenVersion = normalizeJwtTokenVersion(token.tokenVersion);
        session.staffMfaVerified = token.staffMfaVerified === true;
        session.twoFactorEnabled = token.twoFactorEnabled === true;
        session.twoFactorSatisfied = token.twoFactorSatisfied === true;
        session.sid = typeof token.sid === "string" ? token.sid : undefined;
        const signInClaims = sessionSignInClaimsFromToken(token);
        session.signInProvider = signInClaims.signInProvider;
        session.signInAt = signInClaims.signInAt;
        return session;
      },
    },
  };
}

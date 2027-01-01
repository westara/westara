import "server-only";

import { and, eq } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { getToken } from "next-auth/jwt";
import type { OauthSignInPolicyResult } from "@/lib/auth/oauth-sign-in-policy-shared";
import { oauthSignInPolicy } from "@/lib/auth/oauth-sign-in-policy-shared";
import { withServiceDb } from "@/lib/db";
import { accountsAuth, users } from "@/lib/db/auth-schema";
import { getDeploymentMode } from "@/lib/deployment/mode";
import { resolveRegistrationEnabled } from "@/lib/deployment/registration";
import { authSecret, secureAuthCookiesEnabled } from "@/lib/env";
import {
  householdInviteTokenFromCallback,
  parseHouseholdInviteToken,
} from "@/lib/household/household-invite-auth-shared";
import { getInvitePreviewByToken } from "@/lib/household/invites";
import {
  policyAppleLoginEnabled,
  policyGoogleLoginEnabled,
} from "@/lib/ops/platform-policy";
import { ensurePlatformRuntimeSettingsLoaded } from "@/lib/ops/platform-runtime-settings";

import { readNextAuthCallbackPath } from "./nextauth-callback-cookie";
import {
  OAUTH_LINK_INTENT_MAX_AGE_SEC,
  parseOauthLinkIntent,
} from "./oauth-link-intent-shared";
import { spendOauthLinkIntent } from "./oauth-link-once";
import {
  shouldRegisterAppleProvider,
  shouldRegisterGoogleProvider,
} from "./oauth-providers";

export const OAUTH_LINK_INTENT_COOKIE = "westara.oauth-link-intent";

export type EvaluateOauthSignInResult = OauthSignInPolicyResult & {
  /**
   * Apple form_post dropped the Lax session. callbacks.signIn must
   * adapter-link `attachUserId` and return a redirect (skip callbackHandler).
   */
  skipCallbackHandler: boolean;
  attachUserId: string | null;
};

/** Fail-closed stand-in when a session cookie is present but getToken returned null. */
const SESSION_UNDECODED = "__session_undecoded__";

function googleEmailVerified(
  profile: Record<string, unknown> | undefined,
): boolean {
  const value = profile?.email_verified;
  return value === true || value === "true";
}

function applePrivateEmail(
  profile: Record<string, unknown> | undefined,
): boolean {
  const value = profile?.is_private_email;
  return value === true || value === "true";
}

export async function evaluateOauthSignIn(input: {
  provider: "google" | "apple";
  providerAccountId: string;
  email: string | null;
  profile?: Record<string, unknown>;
}): Promise<EvaluateOauthSignInResult> {
  await ensurePlatformRuntimeSettingsLoaded();
  const callbackPath = await readNextAuthCallbackPath();
  const inviteToken =
    householdInviteTokenFromCallback(callbackPath) ||
    parseHouseholdInviteToken(
      (() => {
        try {
          return new URL(callbackPath, "http://local.invalid").searchParams.get(
            "inviteToken",
          );
        } catch {
          return "";
        }
      })(),
    );
  const preview = inviteToken
    ? await getInvitePreviewByToken(inviteToken)
    : null;

  const cookieStore = await cookies();
  const secureCookie = secureAuthCookiesEnabled();
  const sessionCookiePrefix = secureCookie
    ? "__Secure-next-auth.session-token"
    : "next-auth.session-token";
  const hasSessionCookie = cookieStore
    .getAll()
    .some((cookie) => cookie.name.startsWith(sessionCookiePrefix));
  const linkIntentValue = cookieStore.get(OAUTH_LINK_INTENT_COOKIE)?.value;
  const secret = authSecret();
  const signedLinkIntent = parseOauthLinkIntent({
    value: linkIntentValue,
    secret,
    maxAgeSec: OAUTH_LINK_INTENT_MAX_AGE_SEC,
  });
  // Started for Google, it does not connect Apple.
  const parsedLinkIntent =
    signedLinkIntent?.provider === input.provider ? signedLinkIntent : null;

  let signedInUserId: string | null = null;
  try {
    const headerList = await headers();
    const token = await getToken({
      req: {
        cookies: cookieStore,
        headers: headerList,
      } as unknown as Parameters<typeof getToken>[0]["req"],
      secret,
      secureCookie,
    });
    signedInUserId = typeof token?.sub === "string" ? token.sub : null;
  } catch {
    signedInUserId = null;
  }
  if (!signedInUserId && hasSessionCookie) {
    signedInUserId = SESSION_UNDECODED;
  }

  let linkIntent = Boolean(
    signedInUserId &&
      signedInUserId !== SESSION_UNDECODED &&
      parsedLinkIntent?.userId === signedInUserId,
  );
  // Apple form_post is a cross-site POST: Lax session cookies are dropped,
  // SameSite=None link-intent still arrives. Trust the HMAC-bound userId
  // only when no session cookie was present (fail closed if undecoded).
  let hmacSessionStandIn = false;
  if (
    !signedInUserId &&
    !hasSessionCookie &&
    input.provider === "apple" &&
    parsedLinkIntent
  ) {
    signedInUserId = parsedLinkIntent.userId;
    linkIntent = true;
    hmacSessionStandIn = true;
  }

  const sessionLookupId =
    signedInUserId && signedInUserId !== SESSION_UNDECODED
      ? signedInUserId
      : null;

  const [byAccount, byEmail, signedInRow] = await withServiceDb(async (db) => {
    const [accountRow] = await db
      .select({ userId: accountsAuth.userId })
      .from(accountsAuth)
      .where(
        and(
          eq(accountsAuth.provider, input.provider),
          eq(accountsAuth.providerAccountId, input.providerAccountId),
        ),
      )
      .limit(1);
    const email = input.email?.trim().toLowerCase() ?? "";
    const [emailRow] = email
      ? await db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.email, email))
          .limit(1)
      : [];
    const [sessionRow] = sessionLookupId
      ? await db
          .select({ email: users.email, tokenVersion: users.tokenVersion })
          .from(users)
          .where(eq(users.id, sessionLookupId))
          .limit(1)
      : [];
    return [accountRow ?? null, emailRow ?? null, sessionRow ?? null] as const;
  });

  // Signed before an email or password change: that link must not be finished.
  if (signedInRow?.tokenVersion !== parsedLinkIntent?.tokenVersion) {
    linkIntent = false;
  }

  const emailVerified =
    input.provider === "google"
      ? googleEmailVerified(input.profile)
      : Boolean(input.email);

  const policyInput = {
    deploymentMode: getDeploymentMode(),
    socialLoginEnabled:
      input.provider === "google"
        ? policyGoogleLoginEnabled()
        : policyAppleLoginEnabled(),
    provider: input.provider,
    providerConfigured:
      input.provider === "google"
        ? shouldRegisterGoogleProvider()
        : shouldRegisterAppleProvider(),
    email: input.email,
    emailVerified,
    isPrivateEmail:
      input.provider === "apple" ? applePrivateEmail(input.profile) : false,
    existingByAccount: Boolean(byAccount),
    existingByEmail: Boolean(byEmail),
    signedInUserId,
    signedInEmail: signedInRow?.email ?? null,
    linkIntent,
    registrationEnabled: await resolveRegistrationEnabled(),
    invite: {
      live: Boolean(preview && !preview.expired),
      invitedEmail: preview?.email ?? null,
      callbackIsInvite:
        householdInviteTokenFromCallback(callbackPath).length > 0,
    },
  };
  let decision = oauthSignInPolicy(policyInput);
  // Spent last, so that nothing else can use it up. Good for one account.
  if (
    decision.kind === "allow" &&
    decision.reason === "explicit_link" &&
    !(await spendOauthLinkIntent({
      userId: parsedLinkIntent?.userId ?? "",
      intent: linkIntentValue?.trim() ?? "",
    }))
  ) {
    decision = oauthSignInPolicy({ ...policyInput, linkIntent: false });
  }
  const skipCallbackHandler =
    hmacSessionStandIn &&
    decision.kind === "allow" &&
    decision.reason === "explicit_link";
  return {
    ...decision,
    skipCallbackHandler,
    attachUserId: skipCallbackHandler
      ? (parsedLinkIntent?.userId ?? null)
      : null,
  };
}

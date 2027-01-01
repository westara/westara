import "server-only";

import { and, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import {
  OAUTH_LINK_INTENT_MAX_AGE_SEC,
  signOauthLinkIntent,
} from "@/lib/auth/oauth-link-intent-shared";
import { storeOauthLinkIntent } from "@/lib/auth/oauth-link-once";
import {
  shouldRegisterAppleProvider,
  shouldRegisterGoogleProvider,
} from "@/lib/auth/oauth-providers";
import { OAUTH_LINK_INTENT_COOKIE } from "@/lib/auth/oauth-sign-in-policy";
import {
  type OauthUnlinkProvider,
  oauthUnlinkAllowed,
} from "@/lib/auth/oauth-unlink-policy-shared";
import { getLiveUserTokenVersion } from "@/lib/auth/token-version";
import { withServiceDb } from "@/lib/db";
import { accountsAuth, users } from "@/lib/db/auth-schema";
import { authSecret, secureAuthCookiesEnabled } from "@/lib/env";
import {
  policyAppleLoginEnabled,
  policyGoogleLoginEnabled,
} from "@/lib/ops/platform-policy";
import { ensurePlatformRuntimeSettingsLoaded } from "@/lib/ops/platform-runtime-settings";

export type ConnectedAccount = {
  provider: OauthUnlinkProvider;
  providerAccountId: string;
};

export async function listConnectedAccounts(userId: string): Promise<{
  accounts: ConnectedAccount[];
  hasPassword: boolean;
  emailVerified: boolean;
  googleEnabled: boolean;
  appleEnabled: boolean;
}> {
  await ensurePlatformRuntimeSettingsLoaded();
  const [rows, userRow] = await withServiceDb(async (db) => {
    const accounts = await db
      .select({
        provider: accountsAuth.provider,
        providerAccountId: accountsAuth.providerAccountId,
      })
      .from(accountsAuth)
      .where(eq(accountsAuth.userId, userId));
    const [user] = await db
      .select({
        passwordHash: users.passwordHash,
        emailVerified: users.emailVerified,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    return [accounts, user ?? null] as const;
  });

  const accounts = rows.filter(
    (row): row is ConnectedAccount =>
      row.provider === "google" || row.provider === "apple",
  );
  return {
    accounts,
    hasPassword: Boolean(userRow?.passwordHash),
    emailVerified: Boolean(userRow?.emailVerified),
    googleEnabled: policyGoogleLoginEnabled() && shouldRegisterGoogleProvider(),
    appleEnabled: policyAppleLoginEnabled() && shouldRegisterAppleProvider(),
  };
}

/** Lets this browser connect one account of this provider. */
export async function setOauthLinkIntentCookie(input: {
  userId: string;
  sid: string | undefined;
  provider: OauthUnlinkProvider;
}): Promise<void> {
  const { userId, sid, provider } = input;
  const secure = secureAuthCookiesEnabled();
  const tokenVersion = await getLiveUserTokenVersion(userId);
  const intent = signOauthLinkIntent({
    userId,
    tokenVersion,
    provider,
    secret: authSecret(),
  });
  await storeOauthLinkIntent({ userId, sid, intent });
  const store = await cookies();
  store.set({
    name: OAUTH_LINK_INTENT_COOKIE,
    value: intent,
    path: "/",
    maxAge: OAUTH_LINK_INTENT_MAX_AGE_SEC,
    sameSite: secure ? "none" : "lax",
    secure,
    httpOnly: true,
  });
}

export async function clearOauthLinkIntentCookie(): Promise<void> {
  const store = await cookies();
  store.delete(OAUTH_LINK_INTENT_COOKIE);
}

export async function unlinkConnectedAccount(
  userId: string,
  provider: OauthUnlinkProvider,
): Promise<void> {
  const snapshot = await withServiceDb(async (db) => {
    const accounts = await db
      .select({
        provider: accountsAuth.provider,
        providerAccountId: accountsAuth.providerAccountId,
      })
      .from(accountsAuth)
      .where(eq(accountsAuth.userId, userId));
    const [user] = await db
      .select({
        passwordHash: users.passwordHash,
        emailVerified: users.emailVerified,
        email: users.email,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    return { accounts, user };
  });

  if (!snapshot.accounts.some((row) => row.provider === provider)) {
    throw new Error("NOT_LINKED");
  }

  const gate = oauthUnlinkAllowed({
    provider,
    linkedProviders: snapshot.accounts.map((row) => row.provider),
    hasPasswordHash: Boolean(snapshot.user?.passwordHash),
    emailVerified: Boolean(snapshot.user?.emailVerified),
    email: snapshot.user?.email ?? null,
  });
  if (!gate.ok) {
    throw new Error(gate.code);
  }

  await withServiceDb(async (db) => {
    await db
      .delete(accountsAuth)
      .where(
        and(
          eq(accountsAuth.userId, userId),
          eq(accountsAuth.provider, provider),
        ),
      );
  });
}

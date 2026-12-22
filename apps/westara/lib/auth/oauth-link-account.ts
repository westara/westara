import "server-only";

import type { Adapter, AdapterAccount } from "next-auth/adapters";

import { withServiceDb } from "@/lib/db";
import { accountsAuth } from "@/lib/db/auth-schema";

type LinkAccount = NonNullable<Adapter["linkAccount"]>;

/**
 * Wrap adapter.linkAccount after DrizzleAdapter(...) — do not fork the package.
 * Identity rows stay; OAuth secrets are not stored.
 */
export function wrapAuthAdapterLinkAccount(adapter: Adapter): Adapter {
  const inner = adapter.linkAccount;
  if (!inner) return adapter;
  const linkAccount = (async (account: AdapterAccount) => {
    await (inner as (row: AdapterAccount) => Promise<unknown>)({
      ...account,
      access_token: null,
      refresh_token: null,
      id_token: null,
    } as unknown as AdapterAccount);
  }) as LinkAccount;
  return { ...adapter, linkAccount };
}

/**
 * Attach an IdP row without going through NextAuth callbackHandler.
 * Used when Apple form_post dropped the Lax session JWT; HMAC userId is
 * already verified. Tokens are not stored.
 */
export async function linkOauthAccountToUser(input: {
  userId: string;
  provider: string;
  providerAccountId: string;
  type: string;
}): Promise<void> {
  const userId = input.userId.trim();
  const provider = input.provider.trim();
  const providerAccountId = input.providerAccountId.trim();
  const type = input.type.trim() || "oauth";
  if (!userId || !provider || !providerAccountId) {
    throw new Error("OAUTH_LINK_INCOMPLETE");
  }
  await withServiceDb(async (db) => {
    await db.insert(accountsAuth).values({
      userId,
      type,
      provider,
      providerAccountId,
      access_token: null,
      refresh_token: null,
      id_token: null,
    });
  });
}

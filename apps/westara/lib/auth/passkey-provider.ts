import "server-only";

import CredentialsProvider from "next-auth/providers/credentials";

import { PASSKEY_PROVIDER_ID } from "@/lib/auth/passkey-shared";
import { redeemPasskeySignIn } from "@/lib/auth/passkey-sign-in";
import { logger } from "@/lib/logger";

/**
 * Spends the one-time token from `/api/auth/passkey/verify`.
 *
 * Its own provider, not the emailed-link token: that one proves an address
 * and runs what follows from it (registration gate, dropping a password
 * nobody confirmed). A passkey proves an account that already exists.
 */
export function buildPasskeyProvider() {
  return CredentialsProvider({
    id: PASSKEY_PROVIDER_ID,
    name: "Passkey",
    credentials: { token: { label: "Token", type: "text" } },
    async authorize(credentials) {
      const user = await redeemPasskeySignIn(credentials?.token);
      if (user) logger.info("auth.passkey.success", { userId: user.id });
      return user;
    },
  });
}

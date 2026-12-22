/**
 * Whether this session may replace an existing password without the current one.
 * Proof is the sign-in provider on the JWT, plus a short freshness window.
 * A password or OAuth sign-in never qualifies. A missing claim never qualifies.
 */

/** 15 minutes after the magic-link sign-in. */
export const MAGIC_LINK_PASSWORD_REPLACE_MAX_AGE_MS = 15 * 60 * 1000;

const EMAIL_SIGN_IN_PROVIDER = "email";

/** Claims written only from the NextAuth `account` on sign-in, never from `session.update`. */
export function signInClaimsFromAccount(
  account: { provider?: string | null } | null | undefined,
  nowMs: number,
): { signInProvider: string; signInAt: number } | null {
  if (typeof account?.provider !== "string" || account.provider.length === 0) {
    return null;
  }
  return { signInProvider: account.provider, signInAt: nowMs };
}

export function sessionSignInClaimsFromToken(token: {
  signInProvider?: unknown;
  signInAt?: unknown;
}): { signInProvider?: string; signInAt?: number } {
  return {
    signInProvider:
      typeof token.signInProvider === "string"
        ? token.signInProvider
        : undefined,
    signInAt:
      typeof token.signInAt === "number" && Number.isFinite(token.signInAt)
        ? token.signInAt
        : undefined,
  };
}

/** Server page snapshot. `nowMs` defaults here so the page component stays pure. */
export function passwordSheetAuthFromSession(input: {
  provider: string | null | undefined;
  signInAtMs: number | null | undefined;
  nowMs?: number;
}): {
  provider?: string;
  signInAt?: number;
  allowReplace: boolean;
} {
  const nowMs = input.nowMs ?? Date.now();
  return {
    provider: input.provider ?? undefined,
    signInAt:
      typeof input.signInAtMs === "number" ? input.signInAtMs : undefined,
    allowReplace: sessionAllowsPasswordReplaceWithoutCurrent({
      provider: input.provider,
      signInAtMs: input.signInAtMs,
      nowMs,
    }),
  };
}

export function sessionAllowsPasswordReplaceWithoutCurrent(input: {
  provider: string | null | undefined;
  signInAtMs: number | null | undefined;
  nowMs: number;
}): boolean {
  if (input.provider !== EMAIL_SIGN_IN_PROVIDER) return false;
  if (
    typeof input.signInAtMs !== "number" ||
    !Number.isFinite(input.signInAtMs)
  ) {
    return false;
  }
  const ageMs = input.nowMs - input.signInAtMs;
  if (ageMs < 0) return false;
  return ageMs <= MAGIC_LINK_PASSWORD_REPLACE_MAX_AGE_MS;
}

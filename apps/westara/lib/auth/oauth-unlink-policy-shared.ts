/**
 * Last remaining sign-in factor — unlink must not lock the captain out.
 */

export const APPLE_RELAY_EMAIL_DOMAIN = "privaterelay.appleid.com";

export type OauthUnlinkProvider = "google" | "apple";

export function isAppleRelayEmail(email: string | null | undefined): boolean {
  const value = email?.trim().toLowerCase() ?? "";
  return value.endsWith(`@${APPLE_RELAY_EMAIL_DOMAIN}`);
}

export function oauthUnlinkAllowed(input: {
  provider: OauthUnlinkProvider;
  linkedProviders: string[];
  hasPasswordHash: boolean;
  emailVerified: boolean;
  email: string | null;
}): { ok: true } | { ok: false; code: "LAST_SIGN_IN_FACTOR" } {
  const remainingProviders = input.linkedProviders.filter(
    (id) => id !== input.provider,
  );
  const hasOtherIdp = remainingProviders.length > 0;
  const magicLinkViable =
    input.emailVerified && !isAppleRelayEmail(input.email);
  if (input.hasPasswordHash || hasOtherIdp || magicLinkViable) {
    return { ok: true };
  }
  return { ok: false, code: "LAST_SIGN_IN_FACTOR" };
}

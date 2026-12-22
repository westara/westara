/**
 * Map NextAuth / authorize error codes to `auth.errors.*` message keys.
 * Unknown values (including the literal `"undefined"` from `/login?error=undefined`)
 * use the generic sign-in failed copy.
 */

export const AUTH_ERROR_COPY_KEYS = [
  "credentialsSignin",
  "emailNotVerified",
  "rateLimited",
  "turnstileFailed",
  "verification",
  "emailSignin",
  "accessDenied",
  "configuration",
  "couldNotCreateAccount",
  "oauthAccountNotLinked",
  "oauthRegistrationClosed",
  "oauthInviteEmailMismatch",
  "oauthAppleRelayInvite",
  "oauthEmailUnverified",
  "oauthDisabled",
  "oauthLinkRequiresIntent",
  "oauthLinkEmailMismatch",
  "signInFailed",
] as const;

export type AuthErrorCopyKey = (typeof AUTH_ERROR_COPY_KEYS)[number];

const AUTH_ERROR_CODE_TO_COPY: Record<string, AuthErrorCopyKey> = {
  CredentialsSignin: "credentialsSignin",
  EMAIL_NOT_VERIFIED: "emailNotVerified",
  RATE_LIMITED: "rateLimited",
  TURNSTILE_FAILED: "turnstileFailed",
  Verification: "verification",
  EmailSignin: "emailSignin",
  AccessDenied: "accessDenied",
  Configuration: "configuration",
  EmailCreateAccount: "couldNotCreateAccount",
  OAuthAccountNotLinked: "oauthAccountNotLinked",
  OAUTH_ACCOUNT_NOT_LINKED: "oauthAccountNotLinked",
  OAUTH_REGISTRATION_CLOSED: "oauthRegistrationClosed",
  OAUTH_INVITE_EMAIL_MISMATCH: "oauthInviteEmailMismatch",
  OAUTH_APPLE_RELAY_INVITE: "oauthAppleRelayInvite",
  OAUTH_EMAIL_UNVERIFIED: "oauthEmailUnverified",
  OAUTH_DISABLED: "oauthDisabled",
  OAUTH_LINK_REQUIRES_INTENT: "oauthLinkRequiresIntent",
  OAUTH_LINK_EMAIL_MISMATCH: "oauthLinkEmailMismatch",
  CSRF: "signInFailed",
  Callback: "signInFailed",
  Default: "signInFailed",
  Signin: "signInFailed",
};

export function authErrorCopyKey(code: string): AuthErrorCopyKey {
  const normalized = code.trim();
  if (!normalized || normalized === "undefined") return "signInFailed";
  return AUTH_ERROR_CODE_TO_COPY[normalized] ?? "signInFailed";
}

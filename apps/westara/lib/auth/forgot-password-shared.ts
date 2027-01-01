/**
 * Forgot-password entry on top of the existing email sign-in link.
 * Pure: no DB, no secrets. The token lifetime stays the NextAuth Email
 * default (24 hours). This module does not change that.
 */

import { safeAuthCallbackPath } from "@/lib/auth/auth-callback-shared";

/** Same path as NextAuth `pages.verifyRequest`. */
export const EMAIL_LINK_SENT_REDIRECT = "/login?verify=1";

/** Query flag on the post-login callback. Only the forgot-password request sets it. */
export const FORGOT_PASSWORD_QUERY = "forgotPassword";

/** Profile page opens the existing password sheet when this is `1`. */
export const PROFILE_PASSWORD_QUERY = "password";

export const FORGOT_PASSWORD_RESEND_COOLDOWN_SEC = 60;

/**
 * Closed registration and an invite sent to a different address must not
 * tell the login screen whether the mailbox exists. The server still does
 * not send mail or create a user for these codes.
 */
const SILENT_EMAIL_SIGN_IN_ERRORS = new Set([
  "OAUTH_REGISTRATION_CLOSED",
  "OAUTH_INVITE_EMAIL_MISMATCH",
]);

export function isSilentEmailSignInError(code: string): boolean {
  return SILENT_EMAIL_SIGN_IN_ERRORS.has(code);
}

/**
 * Where the link leads after “Forgot or no password?”: straight to the
 * password sheet. Someone on the way to a certain page (an invite, a report)
 * still lands there and gets the banner instead.
 */
export function withForgotPasswordCallback(
  callbackPath: string | null | undefined,
): string {
  const safe = safeAuthCallbackPath(callbackPath);
  const target =
    safe === safeAuthCallbackPath(null) ? profilePasswordSettingsHref() : safe;
  const url = new URL(target, "https://placeholder.invalid");
  url.searchParams.set(FORGOT_PASSWORD_QUERY, "1");
  return `${url.pathname}${url.search}${url.hash}`;
}

/** The person asked for a link in order to set a password. */
export function isSetPasswordCallback(callbackPath: string): boolean {
  const { searchParams } = new URL(
    safeAuthCallbackPath(callbackPath),
    "https://placeholder.invalid",
  );
  return (
    searchParams.get(FORGOT_PASSWORD_QUERY) === "1" ||
    searchParams.get(PROFILE_PASSWORD_QUERY) === "1"
  );
}

export function profilePasswordSettingsHref(): string {
  return `/settings/security?${PROFILE_PASSWORD_QUERY}=1`;
}

/**
 * Existing login magic-link form. Opens the security password sheet after the
 * captain uses the link. Does not add a second mail template.
 */
export function passwordMagicLinkStepUpHref(email: string): string {
  const params = new URLSearchParams({
    magic: "1",
    callbackUrl: profilePasswordSettingsHref(),
  });
  const trimmed = email.trim();
  if (trimmed) params.set("email", trimmed);
  return `/login?${params.toString()}`;
}

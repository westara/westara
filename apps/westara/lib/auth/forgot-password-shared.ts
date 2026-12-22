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
 * Split one translated sentence so the masked address can sit on its own line.
 * The address stays where the locale put `{maskedEmail}`. Punctuation that
 * touches the address stays on that line. This does not join string fragments.
 */
export function splitMagicSentAroundEmail(
  text: string,
  email: string | null | undefined,
): { before: string; email: string | null; punct: string; after: string } {
  if (!email) return { before: text, email: null, punct: "", after: "" };
  const index = text.indexOf(email);
  if (index < 0) return { before: text, email: null, punct: "", after: "" };
  const before = text.slice(0, index).trimEnd();
  const rest = text.slice(index + email.length);
  const punct = /^[.,;:!?)]*/.exec(rest)?.[0] ?? "";
  const after = rest.slice(punct.length).trimStart();
  return { before, email, punct, after };
}

/** First character of the local part, then a fixed mask, then the domain. */
export function maskAuthEmail(email: string): string {
  const trimmed = email.trim().toLowerCase();
  const at = trimmed.lastIndexOf("@");
  if (at <= 0 || at === trimmed.length - 1) return "•••";
  const local = trimmed.slice(0, at);
  const domain = trimmed.slice(at + 1);
  const first = local[0] ?? "•";
  return `${first}•••@${domain}`;
}

/** Append the forgot-password flag to an already-safe callback path. */
export function withForgotPasswordCallback(
  callbackPath: string | null | undefined,
): string {
  const safe = safeAuthCallbackPath(callbackPath);
  const url = new URL(safe, "https://placeholder.invalid");
  url.searchParams.set(FORGOT_PASSWORD_QUERY, "1");
  return `${url.pathname}${url.search}${url.hash}`;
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

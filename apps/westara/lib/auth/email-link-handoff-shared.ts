/**
 * What an emailed sign-in link has to know on its own.
 *
 * The link is often opened on another device or in the mail app's browser, so
 * nothing the sign-up needs may live only in a cookie. The callback path, the
 * campaign fields and the invitation code travel in the link and are cleaned
 * again on the server. Nothing here is a secret or a permission: an invite
 * still has to be live and match the mailbox.
 */

import { normalizeReferralCode } from "@captain/marketing-shared/referral-public-shared";

import { callbackPathFromNextAuthCookie } from "@/lib/auth/auth-callback-shared";
import { normalizeAuthEmailParam } from "@/lib/auth/email-verification-shared";
import { FORGOT_PASSWORD_QUERY } from "@/lib/auth/forgot-password-shared";
import {
  parseSignupAttribution,
  type SignupAttributionPayload,
  signupAttributionToPayload,
  signupAttributionWithoutReferralCode,
} from "@/lib/captain/auth/signup-attribution-shared";

/** Form field on `/api/auth/signin/email` and query key on the emailed link. */
export const EMAIL_LINK_SIGNUP_PARAM = "signup";

/** Query key on the confirm page: this link opens a new account. Copy only. */
export const EMAIL_LINK_NEW_ACCOUNT_PARAM = "new";

const INVITATION_KEY = "invitation";
const MAX_HANDOFF_LENGTH = 1_500;

export type EmailLinkSignup = {
  attribution: SignupAttributionPayload | null;
  invitationCode: string | null;
};

export type EmailLinkRequest = {
  /** Same-origin path from the request itself, or "" when absent or unsafe. */
  callbackPath: string;
  signup: EmailLinkSignup | null;
};

export function serializeEmailLinkSignup(input: {
  attribution?: SignupAttributionPayload | null;
  invitationCode?: string | null;
}): string {
  const attribution = signupAttributionToPayload(
    signupAttributionWithoutReferralCode(
      parseSignupAttribution(input.attribution),
    ),
  );
  const params = new URLSearchParams(attribution);
  const code = normalizeReferralCode(input.invitationCode);
  if (code) params.set(INVITATION_KEY, code);
  return params.toString();
}

export function parseEmailLinkSignup(
  raw: string | null | undefined,
): EmailLinkSignup | null {
  const value = raw?.trim() ?? "";
  if (!value || value.length > MAX_HANDOFF_LENGTH) return null;
  const params = new URLSearchParams(value);
  const attribution =
    signupAttributionToPayload(
      signupAttributionWithoutReferralCode(parseSignupAttribution(params)),
    ) ?? null;
  const invitationCode = normalizeReferralCode(params.get(INVITATION_KEY));
  if (!attribution && !invitationCode) return null;
  return { attribution, invitationCode };
}

/** Read the link facts from the sign-in form body or the callback query. */
export function emailLinkRequestFromParams(
  params: URLSearchParams,
): EmailLinkRequest {
  return {
    callbackPath: callbackPathFromNextAuthCookie(params.get("callbackUrl")),
    signup: parseEmailLinkSignup(params.get(EMAIL_LINK_SIGNUP_PARAM)),
  };
}

export type EmailLinkPurpose = "sign-up" | "sign-in" | "set-password";

/**
 * Which letter to send. Decided on the server and only visible in the mailbox,
 * so the screen stays the same for known and unknown addresses.
 * `null` means the lookup failed: the plain sign-in letter is right for both.
 */
export function emailLinkPurpose(input: {
  accountExists: boolean | null;
  linkUrl: string;
}): EmailLinkPurpose {
  if (input.accountExists === false) return "sign-up";
  try {
    const callback = callbackPathFromNextAuthCookie(
      new URL(input.linkUrl).searchParams.get("callbackUrl"),
    );
    const query = new URL(callback || "/", "https://placeholder.invalid")
      .searchParams;
    return query.get(FORGOT_PASSWORD_QUERY) === "1"
      ? "set-password"
      : "sign-in";
  } catch {
    return "sign-in";
  }
}

/** NextAuth answers with its own error route, which then opens the login. */
const EXPIRED_LINK_PATHS = new Set(["/api/auth/error", "/login"]);

/**
 * Where to send someone whose link was too old or already used. NextAuth only
 * passes on `error=Verification`, so the address and the destination
 * (an invite, for example) would have to be entered again.
 */
export function emailLinkRetryLocation(
  location: string,
  linkParams: URLSearchParams,
  origin: string,
): string {
  let target: URL;
  try {
    target = new URL(location, origin);
  } catch {
    return location;
  }
  if (
    !EXPIRED_LINK_PATHS.has(target.pathname) ||
    target.searchParams.get("error") !== "Verification"
  ) {
    return location;
  }
  target.pathname = "/login";
  const email = normalizeAuthEmailParam(linkParams.get("email"));
  if (email) target.searchParams.set("email", email);
  const { callbackPath } = emailLinkRequestFromParams(linkParams);
  if (callbackPath) target.searchParams.set("callbackUrl", callbackPath);
  return target.toString();
}

/** Browsers may load a link before the person opens it. That is not a click. */
export function isPrefetchRequest(headers: {
  get: (name: string) => string | null;
}): boolean {
  return ["sec-purpose", "purpose", "x-moz"].some((name) =>
    headers.get(name)?.toLowerCase().includes("prefetch"),
  );
}

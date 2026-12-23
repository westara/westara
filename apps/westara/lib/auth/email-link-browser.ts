import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

import { normalizeAuthEmailParam } from "@/lib/auth/email-verification-shared";
import { authSecret, secureAuthCookiesEnabled } from "@/lib/env";

/**
 * Marks the browser that asked for an emailed link.
 *
 * Mail scanners open links before people do and would use up the one-time
 * token, so the link leads to a confirm page with a button. The browser that
 * asked for the link carries this cookie and skips the button. A scanner or
 * another device does not have it and still sees the button.
 *
 * The value is bound to the address. A link someone else requested for another
 * mailbox never signs this browser in without a click.
 */
export const EMAIL_LINK_BROWSER_COOKIE = "westara.email-link";

/** NextAuth Email default: the token itself lives 24 hours. */
const EMAIL_LINK_MAX_AGE_SEC = 24 * 60 * 60;

function emailLinkBrowserMark(email: string): string {
  return createHmac("sha256", authSecret())
    .update(`email-link-browser:${email}`)
    .digest("base64url");
}

/** `Set-Cookie` value, or null when the address is not one. */
export function emailLinkBrowserCookie(rawEmail: string): string | null {
  const email = normalizeAuthEmailParam(rawEmail);
  if (!email) return null;
  return [
    `${EMAIL_LINK_BROWSER_COOKIE}=${emailLinkBrowserMark(email)}`,
    "Path=/auth/confirm",
    `Max-Age=${EMAIL_LINK_MAX_AGE_SEC}`,
    "HttpOnly",
    "SameSite=Lax",
    secureAuthCookiesEnabled() ? "Secure" : "",
  ]
    .filter(Boolean)
    .join("; ");
}

export function browserAskedForEmailLink(input: {
  cookieValue: string | null | undefined;
  email: string | null | undefined;
}): boolean {
  const email = normalizeAuthEmailParam(input.email);
  if (!email || !input.cookieValue) return false;
  const given = Buffer.from(input.cookieValue);
  const expected = Buffer.from(emailLinkBrowserMark(email));
  return given.length === expected.length && timingSafeEqual(given, expected);
}

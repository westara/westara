import { CAPTAIN_LOCALE_QUERY_PARAM } from "@captain/marketing-shared";

import {
  EMAIL_LINK_NEW_ACCOUNT_PARAM,
  EMAIL_LINK_SIGNUP_PARAM,
} from "@/lib/auth/email-link-handoff-shared";
import type { AppRequestLocale } from "@/lib/i18n/app-request-locale-shared";

/** Build a prefetch-safe landing page URL instead of the raw Auth.js callback. */
export function buildMagicLinkConfirmUrl(
  callbackUrl: string,
  options?: {
    newAccount?: boolean;
    signup?: string;
    /** Language of the letter. The link may open on a device that never saw us. */
    locale?: AppRequestLocale;
  },
): string {
  const callback = new URL(callbackUrl);
  const confirm = new URL("/auth/confirm", callback.origin);

  for (const key of ["token", "email", "callbackUrl"] as const) {
    const value = callback.searchParams.get(key);
    if (value) confirm.searchParams.set(key, value);
  }
  if (options?.locale) {
    confirm.searchParams.set(CAPTAIN_LOCALE_QUERY_PARAM, options.locale);
  }
  if (options?.newAccount) {
    confirm.searchParams.set(EMAIL_LINK_NEW_ACCOUNT_PARAM, "1");
  }
  if (options?.signup) {
    confirm.searchParams.set(EMAIL_LINK_SIGNUP_PARAM, options.signup);
  }

  return confirm.toString();
}

export function buildMagicLinkCallbackUrl(
  origin: string,
  params: {
    token: string;
    email: string;
    callbackUrl: string;
    signup?: string;
  },
): string {
  const callback = new URL("/api/auth/callback/email", origin);
  callback.searchParams.set("token", params.token);
  callback.searchParams.set("email", params.email);
  callback.searchParams.set("callbackUrl", params.callbackUrl);
  if (params.signup) {
    callback.searchParams.set(EMAIL_LINK_SIGNUP_PARAM, params.signup);
  }
  return callback.toString();
}

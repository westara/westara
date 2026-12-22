/**
 * Client-safe household-invite join URLs and closed-registration gate.
 * Identity (account) is required; a second tarif is not.
 */

import { appendCallbackQuery } from "@/lib/auth/auth-callback-shared";
import { normalizeAuthEmailParam } from "@/lib/auth/email-verification-shared";

/** 32 random bytes as hex — `createHouseholdInvite` token shape. */
export const HOUSEHOLD_INVITE_TOKEN_PATTERN = /^[a-f0-9]{64}$/i;

export function isHouseholdInviteToken(
  value: string | null | undefined,
): boolean {
  return Boolean(value && HOUSEHOLD_INVITE_TOKEN_PATTERN.test(value.trim()));
}

export function parseHouseholdInviteToken(
  raw: string | null | undefined,
): string {
  const value = raw?.trim() ?? "";
  return isHouseholdInviteToken(value) ? value : "";
}

export function householdInviteCallbackPath(token: string): string {
  return `/invite?token=${encodeURIComponent(token.trim())}`;
}

/** Token from `/invite?token=` (callbackUrl or the invite path itself). */
export function householdInviteTokenFromCallback(
  callbackUrl: string | null | undefined,
): string {
  const value = callbackUrl?.trim() ?? "";
  if (!value.startsWith("/invite")) return "";
  try {
    const url = new URL(value, "http://local.invalid");
    if (url.pathname !== "/invite") return "";
    return parseHouseholdInviteToken(url.searchParams.get("token"));
  } catch {
    return "";
  }
}

export function isHouseholdInviteJoinCallback(
  callbackUrl: string | null | undefined,
): boolean {
  return householdInviteTokenFromCallback(callbackUrl).length > 0;
}

export function householdInviteAllowsClosedRegistration(input: {
  preview: { email: string; expired: boolean } | null;
  email: string;
}): boolean {
  if (!input.preview || input.preview.expired) return false;
  const invited = normalizeAuthEmailParam(input.preview.email);
  const given = normalizeAuthEmailParam(input.email);
  return Boolean(invited && given && invited === given);
}

export type HouseholdInviteRegisterDecision =
  | { kind: "allow" }
  | { kind: "forbidden" }
  | { kind: "mismatch" };

/**
 * Closed-registration exception: live mailbox-locked invite only.
 * Expired / missing tokens never reopen public register.
 */
export function householdInviteRegisterDecision(input: {
  registrationEnabled: boolean;
  preview: { email: string; expired: boolean } | null;
  email: string;
}): HouseholdInviteRegisterDecision {
  const live = input.preview && !input.preview.expired ? input.preview : null;
  const inviteOk = householdInviteAllowsClosedRegistration({
    preview: live,
    email: input.email,
  });
  if (!input.registrationEnabled) {
    return inviteOk ? { kind: "allow" } : { kind: "forbidden" };
  }
  if (live && !inviteOk) return { kind: "mismatch" };
  return { kind: "allow" };
}

export function householdInviteLoginHref(input: {
  token: string;
  email?: string | null;
}): string {
  const callback = householdInviteCallbackPath(input.token);
  const email = normalizeAuthEmailParam(input.email);
  const path = email ? `/login?email=${encodeURIComponent(email)}` : "/login";
  return appendCallbackQuery(path, callback);
}

export function householdInviteSignUpHref(input: {
  token: string;
  email?: string | null;
}): string {
  const callback = householdInviteCallbackPath(input.token);
  const params = new URLSearchParams();
  const email = normalizeAuthEmailParam(input.email);
  if (email) params.set("email", email);
  const token = parseHouseholdInviteToken(input.token);
  if (token) params.set("inviteToken", token);
  const qs = params.toString();
  const path = qs ? `/sign-up?${qs}` : "/sign-up";
  return appendCallbackQuery(path, callback);
}

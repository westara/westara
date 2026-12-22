/**
 * Pure OAuth sign-in gate (SaaS Google/Apple). No DB, no server-only.
 * Invite / closed-reg rules reuse householdInviteRegisterDecision.
 */

import { isAppleRelayEmail } from "@/lib/auth/oauth-unlink-policy-shared";
import { householdInviteRegisterDecision } from "@/lib/household/household-invite-auth-shared";

export const OAUTH_DENY_CODES = [
  "OAUTH_DISABLED",
  "OAUTH_EMAIL_UNVERIFIED",
  "OAUTH_ACCOUNT_NOT_LINKED",
  "OAUTH_REGISTRATION_CLOSED",
  "OAUTH_INVITE_EMAIL_MISMATCH",
  "OAUTH_APPLE_RELAY_INVITE",
  "OAUTH_LINK_REQUIRES_INTENT",
  "OAUTH_LINK_EMAIL_MISMATCH",
] as const;

export type OauthSignInPolicyInput = {
  deploymentMode: "saas" | "sovereign";
  /** Per-provider Ops flag (Google and Apple are independent). */
  socialLoginEnabled: boolean;
  provider: "google" | "apple";
  providerConfigured: boolean;
  email: string | null;
  emailVerified: boolean;
  isPrivateEmail: boolean;
  existingByAccount: boolean;
  existingByEmail: boolean;
  signedInUserId: string | null;
  /** Session mailbox — required for Settings explicit link (except Apple relay). */
  signedInEmail: string | null;
  linkIntent: boolean;
  registrationEnabled: boolean;
  invite: {
    live: boolean;
    invitedEmail: string | null;
    callbackIsInvite: boolean;
  };
};

export type OauthSignInPolicyResult =
  | { kind: "allow"; reason: "existing_oauth" | "new_user" | "explicit_link" }
  | { kind: "deny"; code: (typeof OAUTH_DENY_CODES)[number] };

export function oauthSignInPolicy(
  input: OauthSignInPolicyInput,
): OauthSignInPolicyResult {
  const isPrivateEmail =
    input.isPrivateEmail ||
    (input.provider === "apple" && isAppleRelayEmail(input.email));

  if (
    input.deploymentMode === "sovereign" ||
    !input.socialLoginEnabled ||
    !input.providerConfigured
  ) {
    return { kind: "deny", code: "OAUTH_DISABLED" };
  }

  if (input.existingByAccount) {
    return { kind: "allow", reason: "existing_oauth" };
  }

  if (!input.email || !input.emailVerified) {
    return { kind: "deny", code: "OAUTH_EMAIL_UNVERIFIED" };
  }

  if (input.signedInUserId && !input.linkIntent) {
    return { kind: "deny", code: "OAUTH_LINK_REQUIRES_INTENT" };
  }

  const explicitLink = Boolean(input.signedInUserId && input.linkIntent);
  if (input.existingByEmail && !input.existingByAccount && !explicitLink) {
    return { kind: "deny", code: "OAUTH_ACCOUNT_NOT_LINKED" };
  }

  if (explicitLink) {
    if (input.provider === "apple" && isPrivateEmail) {
      return { kind: "allow", reason: "explicit_link" };
    }
    const sessionEmail = input.signedInEmail?.trim().toLowerCase() ?? "";
    const idpEmail = input.email.trim().toLowerCase();
    if (sessionEmail && sessionEmail === idpEmail) {
      return { kind: "allow", reason: "explicit_link" };
    }
    return { kind: "deny", code: "OAUTH_LINK_EMAIL_MISMATCH" };
  }

  if (
    input.provider === "apple" &&
    isPrivateEmail &&
    (input.invite.live || input.invite.callbackIsInvite)
  ) {
    return { kind: "deny", code: "OAUTH_APPLE_RELAY_INVITE" };
  }

  const preview = input.invite.invitedEmail
    ? { email: input.invite.invitedEmail, expired: !input.invite.live }
    : null;
  const gate = householdInviteRegisterDecision({
    registrationEnabled: input.registrationEnabled,
    preview,
    email: input.email,
  });
  if (gate.kind === "forbidden") {
    return { kind: "deny", code: "OAUTH_REGISTRATION_CLOSED" };
  }
  if (gate.kind === "mismatch") {
    return { kind: "deny", code: "OAUTH_INVITE_EMAIL_MISMATCH" };
  }

  return { kind: "allow", reason: "new_user" };
}

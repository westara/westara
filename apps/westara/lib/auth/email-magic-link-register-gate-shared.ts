/**
 * Closed-registration gate for Email/magic-link *new* users.
 * Existing mailboxes may still request and consume a magic link when signup is closed.
 */

import { householdInviteRegisterDecision } from "@/lib/household/household-invite-auth-shared";

export type EmailMagicLinkRegisterGateResult =
  | { ok: true }
  | {
      ok: false;
      code: "OAUTH_REGISTRATION_CLOSED" | "OAUTH_INVITE_EMAIL_MISMATCH";
    };

export function emailMagicLinkRegisterGate(input: {
  existingUser: boolean;
  registrationEnabled: boolean;
  preview: { email: string; expired: boolean } | null;
  email: string;
}): EmailMagicLinkRegisterGateResult {
  if (input.existingUser) return { ok: true };
  const gate = householdInviteRegisterDecision({
    registrationEnabled: input.registrationEnabled,
    preview: input.preview,
    email: input.email,
  });
  if (gate.kind === "forbidden") {
    return { ok: false, code: "OAUTH_REGISTRATION_CLOSED" };
  }
  if (gate.kind === "mismatch") {
    return { ok: false, code: "OAUTH_INVITE_EMAIL_MISMATCH" };
  }
  return { ok: true };
}

/** Client-safe onboarding partner-invite gate (Family / sovereign only). */

export type OnboardingPartnerInviteDecision =
  | { status: "ready"; email: string }
  | { status: "empty" }
  | { status: "plan_locked" };

/**
 * Whether a typed partner email should be sent at complete.
 * Empty = skip quietly. Plan-locked = do not call the invite API.
 */
export function resolveOnboardingPartnerInvite(input: {
  partnerEmail?: string | null;
  canInvite: boolean;
  /** Seated invitees inherit Family features — never invite onto their owned shell. */
  seatedAsInvitee?: boolean;
}): OnboardingPartnerInviteDecision {
  if (input.seatedAsInvitee) return { status: "empty" };
  const email = input.partnerEmail?.trim().toLowerCase() ?? "";
  if (!email) return { status: "empty" };
  if (!input.canInvite) return { status: "plan_locked" };
  return { status: "ready", email };
}

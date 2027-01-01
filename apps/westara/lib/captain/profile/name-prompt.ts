import "server-only";

import { isReturningSignIn } from "@/lib/auth/passkey-shared";
import { getSession } from "@/lib/auth/session";
import { getCaptainProfile } from "@/lib/captain/profile";
import { givenDisplayName } from "@/lib/captain/profile/placeholder-name-shared";
import { hasDismissedNotice } from "@/lib/captain/whats-new/whats-new-service";
import { demoActorIsBlocked } from "@/lib/demo/demo-mail-actor";
import { getOnboardingStatus } from "@/lib/onboarding/onboarding-service";

/** Stored with the closed "What's new" notes: a no holds on every device. */
export const NAME_PROMPT_NOTICE_ID = "name-prompt";

/** Someone who signed up by email and never said what to call them. */
export async function captainNeedsName(userId: string): Promise<boolean> {
  const { displayName } = await getCaptainProfile(userId);
  return !givenDisplayName(displayName);
}

/**
 * One quiet question on Home. Never during onboarding: it waits for the first
 * account or booking (`startedUsing`) or for the next sign-in, and a no is
 * final. The caller already knows that there is no name.
 */
export async function shouldAskForName(
  userId: string,
  startedUsing: boolean,
): Promise<boolean> {
  const { completedAt } = await getOnboardingStatus(userId);
  if (!completedAt) return false;
  if (!startedUsing) {
    const session = await getSession();
    if (!isReturningSignIn(session?.signInAt, completedAt)) return false;
  }
  const [declined, demo] = await Promise.all([
    hasDismissedNotice(userId, NAME_PROMPT_NOTICE_ID),
    demoActorIsBlocked({ userId }),
  ]);
  return !declined && !demo;
}

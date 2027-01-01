import "server-only";

import type { Session } from "next-auth";

import { DomainError } from "@/lib/api/domain-error-shared";
import { isSessionSid } from "@/lib/auth/captain-session-shared";
import { listConnectedAccounts } from "@/lib/auth/connected-accounts";
import type { PasskeyConfirmer } from "@/lib/auth/passkey-challenge";
import type { PasskeyRelyingParty } from "@/lib/auth/passkey-relying-party";
import {
  isRecentSignIn,
  isReturningSignIn,
  mayOfferPasskey,
  PASSKEYS_PER_CAPTAIN_MAX,
  type PasskeyOffer,
  type PasskeySettingsSnapshot,
} from "@/lib/auth/passkey-shared";
import {
  activePasskeyHost,
  resolvePasskeysEnabled,
} from "@/lib/auth/passkey-switch";
import { listPasskeys } from "@/lib/auth/passkeys";
import { getSession } from "@/lib/auth/session";
import {
  AuthRateLimitError,
  type AuthThrottleScope,
  consumeAuthRateLimit,
} from "@/lib/auth/throttle";
import { isCaptainTwoFactorEnabled } from "@/lib/auth/two-factor";
import { hasFirstRealTask } from "@/lib/captain/core/family-wealth-onboarding";
import { hasDismissedNotice } from "@/lib/captain/whats-new/whats-new-service";
import { demoActorIsBlocked } from "@/lib/demo/demo-mail-actor";
import { getOnboardingStatus } from "@/lib/onboarding/onboarding-service";

/** Stored with the closed "What's new" notes: a no holds on every device. */
export const PASSKEY_OFFER_NOTICE_ID = "passkey-offer";

/** Demo logins are shared, so nobody may leave their own key on one. */
async function relyingPartyFor(
  userId: string,
): Promise<PasskeyRelyingParty | null> {
  const rp = await activePasskeyHost();
  if (!rp || (await demoActorIsBlocked({ userId }))) return null;
  return rp;
}

async function consumeBudget(
  scope: AuthThrottleScope,
  userId: string,
): Promise<void> {
  try {
    await consumeAuthRateLimit(scope, userId);
  } catch (error) {
    if (error instanceof AuthRateLimitError) {
      throw new DomainError("RATE_LIMITED");
    }
    throw error;
  }
}

/** Every change counts against one budget per person. */
export const consumePasskeyChange = (userId: string) =>
  consumeBudget("passkey_manage", userId);

/** "Confirm with passkey" has its own, so it never blocks the change itself. */
export const consumePasskeyConfirmTry = (userId: string) =>
  consumeBudget("passkey_confirm", userId);

/** A confirmation belongs to one session. Without its row there is none. */
export function requirePasskeyConfirmer(
  userId: string,
  session: Pick<Session, "sid"> | null,
): PasskeyConfirmer {
  const sid = session?.sid;
  if (!isSessionSid(sid)) throw new DomainError("PASSKEY_UNAVAILABLE");
  return { userId, sid };
}

/** Adding and confirming need the host. Renaming and removing never do. */
export async function requirePasskeyHost(
  userId: string,
): Promise<PasskeyRelyingParty> {
  const rp = await relyingPartyFor(userId);
  if (!rp) throw new DomainError("PASSKEY_UNAVAILABLE");
  return rp;
}

export async function getPasskeySettings(
  userId: string,
): Promise<PasskeySettingsSnapshot> {
  const [rp, enabled, passkeys, twoFactorEnabled, session] = await Promise.all([
    relyingPartyFor(userId),
    resolvePasskeysEnabled(),
    listPasskeys(userId),
    isCaptainTwoFactorEnabled(userId),
    getSession(),
  ]);
  return {
    available: rp != null,
    paused: !enabled,
    passkeys,
    twoFactorEnabled,
    recentSignIn: isRecentSignIn(session?.signInAt, Date.now()),
    canConfirm: rp != null && passkeys.length > 0 && isSessionSid(session?.sid),
  };
}

const NO_OFFER: PasskeyOffer = {
  show: false,
  later: false,
  anotherDevice: false,
};

/**
 * One quiet offer for someone whose only way in is an email. It waits for the
 * first account or booking, or for the next sign-in, and ends with a passkey,
 * a password, a linked Google or Apple account, or a no.
 *
 * Someone who has a passkey and still came in by email may be on a device
 * without one. The browser knows whether that was settled there already.
 */
export async function getPasskeyOffer(userId: string): Promise<PasskeyOffer> {
  const session = await getSession();
  if (session?.signInProvider !== "email") return NO_OFFER;
  const { completedAt } = await getOnboardingStatus(userId);
  if (
    !mayOfferPasskey({
      signInProvider: session.signInProvider,
      signInAtMs: session.signInAt,
      onboardingCompletedAt: completedAt,
      nowMs: Date.now(),
    })
  ) {
    return NO_OFFER;
  }
  const [rp, passkeys, declined, waysIn] = await Promise.all([
    relyingPartyFor(userId),
    listPasskeys(userId),
    hasDismissedNotice(userId, PASSKEY_OFFER_NOTICE_ID),
    listConnectedAccounts(userId),
  ]);
  if (!rp) return NO_OFFER;
  if (passkeys.length > 0) {
    const anotherDevice = passkeys.length < PASSKEYS_PER_CAPTAIN_MAX;
    return { show: anotherDevice, later: false, anotherDevice };
  }
  if (declined || waysIn.hasPassword || waysIn.accounts.length > 0) {
    return NO_OFFER;
  }
  const ready =
    isReturningSignIn(session.signInAt, completedAt) ||
    (await hasFirstRealTask(userId));
  return { show: ready, later: !ready, anotherDevice: false };
}

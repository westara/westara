import "server-only";

import { cookies } from "next/headers";
import type { Session } from "next-auth";

import { DomainError } from "@/lib/api/domain-error-shared";
import {
  holdsPasskeyConfirmGrant,
  PASSKEY_CONFIRM_COOKIE,
  spendPasskeyConfirmGrant,
} from "@/lib/auth/passkey-challenge";
import { isRecentSignIn } from "@/lib/auth/passkey-shared";
import { resolvePasskeysEnabled } from "@/lib/auth/passkey-switch";
import {
  assertCaptainTwoFactorProof,
  CaptainTwoFactorProofError,
} from "@/lib/auth/two-factor";
import {
  assertWithinCaptainTwoFactorRateLimit,
  CaptainTwoFactorRateLimitError,
  recordCaptainTwoFactorAttempt,
} from "@/lib/auth/two-factor-throttle";

/**
 * Proof that the person is here now: a sign-in from the last minutes, or
 * "Confirm with passkey". Both calls throw `RECENT_SIGN_IN_REQUIRED`.
 */
export type RecentPersonProof = {
  /** Before the checks. Uses nothing up. */
  require(): Promise<void>;
  /**
   * Right before the change, and always. A confirmation is good for one, so of
   * two requests at once only one gets through.
   */
  spend(): Promise<void>;
};

export function recentPersonProof(input: {
  userId: string;
  session: Pick<Session, "signInAt" | "sid"> | null;
}): RecentPersonProof {
  const { userId, session } = input;
  const who = { userId, sid: session?.sid };
  // Asked once: a sign-in does not grow too old between the two calls.
  const recent = isRecentSignIn(session?.signInAt, Date.now());
  const check = async (grantIsGood: typeof holdsPasskeyConfirmGrant) => {
    if (recent) return;
    const grant = (await cookies()).get(PASSKEY_CONFIRM_COOKIE)?.value;
    // Paused by Ops: a confirmation from a moment ago ends as well.
    const good =
      grant != null &&
      (await resolvePasskeysEnabled()) &&
      (await grantIsGood(who, grant));
    if (!good) throw new DomainError("RECENT_SIGN_IN_REQUIRED");
  };
  return {
    require: () => check(holdsPasskeyConfirmGrant),
    spend: () => check(spendPasskeyConfirmGrant),
  };
}

/**
 * Adding or removing a passkey changes who gets in. An open session is not
 * enough: the person must be here now, and with two-factor on it takes a code.
 */
export async function assertPasskeyStepUp(input: {
  userId: string;
  session: Pick<Session, "signInAt" | "sid"> | null;
  totpCode?: string;
  recovery?: boolean;
}): Promise<void> {
  const { userId } = input;
  const person = recentPersonProof(input);
  await person.require();
  try {
    await assertWithinCaptainTwoFactorRateLimit("totp_manage", userId);
    await assertCaptainTwoFactorProof({
      userId,
      code: input.totpCode,
      recovery: input.recovery,
    });
  } catch (error) {
    if (error instanceof CaptainTwoFactorRateLimitError) {
      throw new DomainError("RATE_LIMITED");
    }
    if (
      error instanceof CaptainTwoFactorProofError &&
      error.code === "INVALID_TWO_FACTOR"
    ) {
      await recordCaptainTwoFactorAttempt("totp_manage", userId);
    }
    throw error;
  }
  await person.spend();
}

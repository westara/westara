"use client";

import type { Session } from "next-auth";

import { isCaptainTwoFactorPendingSession } from "@/lib/auth/two-factor-shared";

export type CaptainTwoFactorSessionUpdater = (data: {
  twoFactorSatisfied: boolean;
  twoFactorGrant?: string;
}) => Promise<Session | null | undefined>;

export const CAPTAIN_TWO_FACTOR_SESSION_REFRESH_FAILED =
  "Could not refresh your session. Try verifying again.";

export async function completeCaptainTwoFactorSessionAndNavigate(input: {
  update: CaptainTwoFactorSessionUpdater;
  callbackUrl: string;
  twoFactorGrant: string;
  onError: (message: string) => void;
}): Promise<boolean> {
  if (!input.twoFactorGrant.trim()) {
    input.onError(CAPTAIN_TWO_FACTOR_SESSION_REFRESH_FAILED);
    return false;
  }

  const session = await input.update({
    twoFactorSatisfied: true,
    twoFactorGrant: input.twoFactorGrant,
  });
  if (isCaptainTwoFactorPendingSession(session)) {
    input.onError(CAPTAIN_TWO_FACTOR_SESSION_REFRESH_FAILED);
    return false;
  }
  if (!session?.user?.id) {
    input.onError(CAPTAIN_TWO_FACTOR_SESSION_REFRESH_FAILED);
    return false;
  }

  window.location.assign(input.callbackUrl);
  return true;
}

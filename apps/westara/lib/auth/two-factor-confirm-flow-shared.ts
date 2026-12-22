/**
 * Client flow after the captain enters the setup code.
 *
 * Only the confirm POST decides success. Once it succeeds, 2FA is on: a failed
 * session update or settings refetch (for example a 401 while the session
 * rotates after the token_version bump) must not surface as "Could not
 * confirm authenticator".
 */
export type CaptainTwoFactorConfirmResponse = {
  recoveryCodes: string[];
  twoFactorGrant: string;
};

export type CaptainTwoFactorConfirmFlowResult =
  | { kind: "failed"; error: unknown }
  | {
      kind: "enabled";
      recoveryCodes: string[];
      /** Session now carries the satisfied 2FA claim. */
      sessionRefreshed: boolean;
      /** Settings snapshot reloaded from the server. */
      snapshotRefreshed: boolean;
    };

export async function runCaptainTwoFactorConfirmFlow(deps: {
  postConfirm: () => Promise<CaptainTwoFactorConfirmResponse>;
  updateSession: (twoFactorGrant: string) => Promise<unknown>;
  isSessionReady: (session: unknown) => boolean;
  refreshSnapshot: () => Promise<void>;
}): Promise<CaptainTwoFactorConfirmFlowResult> {
  let data: CaptainTwoFactorConfirmResponse;
  try {
    data = await deps.postConfirm();
  } catch (error) {
    return { kind: "failed", error };
  }

  let sessionRefreshed = false;
  try {
    sessionRefreshed = deps.isSessionReady(
      await deps.updateSession(data.twoFactorGrant),
    );
  } catch {
    sessionRefreshed = false;
  }

  let snapshotRefreshed = false;
  if (sessionRefreshed) {
    try {
      await deps.refreshSnapshot();
      snapshotRefreshed = true;
    } catch {
      snapshotRefreshed = false;
    }
  }

  return {
    kind: "enabled",
    recoveryCodes: data.recoveryCodes,
    sessionRefreshed,
    snapshotRefreshed,
  };
}

/**
 * Runs at most one piece of work at a time. A call while one is in flight
 * returns `null` and does nothing (double tap, Enter + click), so there is no
 * second confirm POST against an already-rotated session and no duplicate
 * toasts. Work is passed per call so React handlers use their latest closure.
 */
export function createSingleFlight<T>(): (
  work: () => Promise<T>,
) => Promise<T> | null {
  let inFlight = false;
  return (work) => {
    if (inFlight) return null;
    inFlight = true;
    return work().finally(() => {
      inFlight = false;
    });
  };
}

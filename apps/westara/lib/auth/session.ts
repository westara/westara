import { getServerSession } from "next-auth";
import { cache } from "react";

import { isSessionSid } from "@/lib/auth/captain-session-shared";
import { readCaptainSessionSidGate } from "@/lib/auth/captain-session-status";
import {
  getLiveUserTokenVersion,
  isCaptainSessionTokenValid,
  isRevokeOthersReissueStillValid,
  MISSING_USER_TOKEN_VERSION,
  normalizeJwtTokenVersion,
} from "@/lib/auth/token-version";
import { isCaptainTwoFactorPendingSession } from "@/lib/auth/two-factor-shared";

import { getAuthOptions } from "./config";

/**
 * Per-request session with deleted-account and revoked-session rejection.
 * JWT can outlive ops tenant wipe or a token_version bump; routes the proxy
 * skips (public prefixes, static-looking paths) rely on this check.
 */
const resolveLiveSession = cache(async () => {
  const session = await getServerSession(getAuthOptions());
  const userId = session?.user?.id;
  if (!userId) return null;

  try {
    const currentVersion = await getLiveUserTokenVersion(userId);
    const sessionVersion = normalizeJwtTokenVersion(session.tokenVersion);
    if (!isCaptainSessionTokenValid(sessionVersion, currentVersion)) {
      const sid = typeof session.sid === "string" ? session.sid : "";
      const reissueGate =
        sid && isSessionSid(sid) ? await readCaptainSessionSidGate(sid) : null;
      const stillKept = isRevokeOthersReissueStillValid({
        sessionVersion,
        currentVersion,
        sidActive: reissueGate?.status === "active",
        reissueUntil: reissueGate?.reissueUntil ?? null,
        now: new Date(),
      });
      if (!stillKept) return null;
    }
  } catch {
    // DB blip: fail open for reads (proxy already fails open on version check).
    // API routes still use this session; better a rare blip than mass logout.
    return session;
  }

  return session;
});

export function getSession() {
  return resolveLiveSession();
}

export async function requireUserId() {
  const session = await getSession();
  const userId = session?.user?.id;
  if (!userId || isCaptainTwoFactorPendingSession(session)) {
    throw new Error("Unauthorized");
  }
  return userId;
}

/**
 * Resolves the authenticated user id for API route handlers, returning `null`
 * instead of throwing so callers can emit a consistent `401` response. Use in
 * place of inline `getServerSession(authOptions)` checks.
 *
 * Rejects JWTs for deleted accounts (ops tenant wipe) and revoked sessions
 * (token_version mismatch — same rule as proxy).
 */
export async function getApiUserId(options?: {
  allowTwoFactorPending?: boolean;
}): Promise<string | null> {
  const session = await getSession();
  const userId = session?.user?.id ?? null;
  if (!userId) return null;
  if (
    !options?.allowTwoFactorPending &&
    isCaptainTwoFactorPendingSession(session)
  ) {
    return null;
  }
  return userId;
}

/** @internal test/export — sentinel re-export for callers that need the constant */
export { MISSING_USER_TOKEN_VERSION };

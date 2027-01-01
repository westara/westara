import "server-only";

import { and, eq, isNull, lt } from "drizzle-orm";

import {
  isSessionSid,
  SESSION_LAST_SEEN_MIN_INTERVAL_MS,
} from "@/lib/auth/captain-session-shared";
import { recordHouseholdActiveDay } from "@/lib/auth/last-seen";
import { withServiceDb } from "@/lib/db";
import { captainSessions } from "@/lib/db/captain-sessions-schema";
import { logger } from "@/lib/logger";

export type CaptainSessionSidStatus =
  | "active"
  | "revoked"
  | "missing"
  | "error";

/**
 * Live sid lookup. No cache: revoke must apply on the next request.
 * A database error fails open (`error`). Does not log the sid or headers.
 */
export type CaptainSessionSidGate = {
  status: CaptainSessionSidStatus;
  reissueUntil: Date | null;
};

export async function readCaptainSessionSidGate(
  sid: string,
): Promise<CaptainSessionSidGate> {
  if (!isSessionSid(sid)) return { status: "missing", reissueUntil: null };
  try {
    const [row] = await withServiceDb((db) =>
      db
        .select({
          revokedAt: captainSessions.revokedAt,
          reissueUntil: captainSessions.reissueUntil,
        })
        .from(captainSessions)
        .where(eq(captainSessions.id, sid))
        .limit(1),
    );
    if (!row) return { status: "missing", reissueUntil: null };
    if (row.revokedAt) return { status: "revoked", reissueUntil: null };
    return { status: "active", reissueUntil: row.reissueUntil };
  } catch (error) {
    logger.error("auth.session_sid_check_failed", {
      message: error instanceof Error ? error.message : String(error),
    });
    return { status: "error", reissueUntil: null };
  }
}

export async function readCaptainSessionSidStatus(
  sid: string,
): Promise<CaptainSessionSidStatus> {
  const gate = await readCaptainSessionSidGate(sid);
  return gate.status;
}

/**
 * At most one write per 5 minutes. The JWT `sidSeenAt` gate is the first
 * filter; this predicate is the second, so a reset claim cannot stamp every request.
 * When activity advances, also records the Europe/Berlin active day in
 * `household_login_days` (idempotent, failure-tolerant) so staying signed in
 * counts toward Day-7 returns.
 */
export async function touchCaptainSessionLastSeen(
  sid: string,
  userId: string,
  now = new Date(),
): Promise<void> {
  if (!isSessionSid(sid) || !isSessionSid(userId)) return;
  const cutoff = new Date(now.getTime() - SESSION_LAST_SEEN_MIN_INTERVAL_MS);
  const updated = await withServiceDb((db) =>
    db
      .update(captainSessions)
      .set({ lastSeenAt: now })
      .where(
        and(
          eq(captainSessions.id, sid),
          eq(captainSessions.userId, userId),
          isNull(captainSessions.revokedAt),
          lt(captainSessions.lastSeenAt, cutoff),
        ),
      )
      .returning({ id: captainSessions.id }),
  );
  if (updated.length > 0) {
    await recordHouseholdActiveDay(userId, now);
  }
}

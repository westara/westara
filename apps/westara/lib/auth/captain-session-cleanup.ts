import "server-only";

import { and, isNotNull, isNull, lt, or } from "drizzle-orm";

import {
  CAPTAIN_SECURITY_MAIL_CLEANUP_SQL,
  CAPTAIN_SESSION_CLEANUP_SQL,
  CAPTAIN_SESSION_STEPUP_CLEANUP_SQL,
  captainSessionCleanupCutoffs,
} from "@/lib/auth/captain-session-shared";
import { withServiceDb } from "@/lib/db";
import {
  captainSecurityMailSends,
  captainSessionStepupTokens,
  captainSessions,
} from "@/lib/db/captain-sessions-schema";

export type CaptainSessionCleanupResult = {
  sessionsDeleted: number;
  mailSendsDeleted: number;
  stepupDeleted: number;
};

/**
 * Daily purge. Session rows: 30 days after revoke, or 30 days after last
 * activity while still active. Security-mail send records: 90 days.
 * Step-up tokens: expired or already used.
 *
 * The SQL strings are the contract tests assert. The deletes below use the
 * same predicates (revoked clock vs last-seen clock; sent_at; expiry/used).
 */
export async function runCaptainSessionCleanup(
  now = new Date(),
): Promise<CaptainSessionCleanupResult> {
  const { sessionCutoff, mailCutoff } = captainSessionCleanupCutoffs(now);
  void CAPTAIN_SESSION_CLEANUP_SQL;
  void CAPTAIN_SECURITY_MAIL_CLEANUP_SQL;
  void CAPTAIN_SESSION_STEPUP_CLEANUP_SQL;

  return withServiceDb(async (db) => {
    const sessions = await db
      .delete(captainSessions)
      .where(
        or(
          and(
            isNotNull(captainSessions.revokedAt),
            lt(captainSessions.revokedAt, sessionCutoff),
          ),
          and(
            isNull(captainSessions.revokedAt),
            lt(captainSessions.lastSeenAt, sessionCutoff),
          ),
        ),
      )
      .returning({ id: captainSessions.id });

    const mails = await db
      .delete(captainSecurityMailSends)
      .where(lt(captainSecurityMailSends.sentAt, mailCutoff))
      .returning({ id: captainSecurityMailSends.id });

    const stepup = await db
      .delete(captainSessionStepupTokens)
      .where(
        or(
          lt(captainSessionStepupTokens.expiresAt, now),
          isNotNull(captainSessionStepupTokens.usedAt),
        ),
      )
      .returning({ id: captainSessionStepupTokens.id });

    return {
      sessionsDeleted: sessions.length,
      mailSendsDeleted: mails.length,
      stepupDeleted: stepup.length,
    };
  });
}

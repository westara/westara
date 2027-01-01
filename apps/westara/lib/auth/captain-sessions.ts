import "server-only";

import { randomUUID } from "node:crypto";
import { and, desc, eq, isNull, ne, sql } from "drizzle-orm";
import { headers } from "next/headers";
import { captainMailGreetingName } from "@/lib/auth/auth-email-copy-shared";
import { resolveAuthEmailLocale } from "@/lib/auth/auth-email-locale";
import { isAuthUserUuid } from "@/lib/auth/auth-signin-side-effects-shared";
import { readPreviousCaptainSessionSid } from "@/lib/auth/captain-session-cookie";
import {
  buildNewSignInEmail,
  formatSessionEmailTime,
} from "@/lib/auth/captain-session-email-shared";
import {
  captainSessionWritesSkipped,
  classifySessionSid,
  deviceLabelFromUserAgent,
  isBrandNewCaptainAccount,
  isSessionSid,
  lastSeenTouchDue,
  parseVercelGeo,
  type SessionJwtClaims,
  sessionsVisibleToViewer,
  shouldSendNewDeviceEmail,
  signInSessionMailFactsFromRow,
} from "@/lib/auth/captain-session-shared";
import {
  readCaptainSessionSidStatus,
  touchCaptainSessionLastSeen,
} from "@/lib/auth/captain-session-status";
import { resolvePublicEmailAssetOrigin } from "@/lib/auth/email-provider-shared";
import { handleNewSignInEmailResult } from "@/lib/auth/new-sign-in-email-outcome";
import { isVercelPreviewDeployment } from "@/lib/auth/oauth-providers";
import { invalidateUserTokenVersionCache } from "@/lib/auth/token-version";
import { revokeOthersReissueUntil } from "@/lib/auth/token-version-shared";
import type { CaptainDb } from "@/lib/db";
import { withServiceDb, withServiceDbTransaction } from "@/lib/db";
import { profiles, users } from "@/lib/db/auth-schema";
import {
  captainSecurityMailSends,
  captainSessions,
} from "@/lib/db/captain-sessions-schema";
import { demoActorIsBlocked } from "@/lib/demo/demo-mail-actor";
import { isSovereign } from "@/lib/deployment/mode";
import { sendCaptainEmail } from "@/lib/email/resend-client";
import { logger } from "@/lib/logger";
import { scheduleServerAfter } from "@/lib/server-after";

export type CaptainSessionListItem = {
  id: string;
  deviceLabel: string;
  city: string | null;
  country: string | null;
  createdAt: string;
  lastSeenAt: string;
  current: boolean;
};

export function captainAppOrigin(): string {
  const raw =
    process.env.NEXTAUTH_URL ||
    process.env.AUTH_URL ||
    "https://app.westara.io";
  try {
    return new URL(raw).origin;
  } catch {
    return "https://app.westara.io";
  }
}

export function captainEmailAssetOrigin(): string {
  return resolvePublicEmailAssetOrigin({
    nextAuthUrl: process.env.NEXTAUTH_URL,
    authUrl: process.env.AUTH_URL,
  });
}

/**
 * Insert a session row and, when this device+country pair is new, send the
 * security mail. Preview and demo skip both. A failure returns null and the
 * JWT stays without `sid` (treated as legacy) so sign-in still works.
 */
export async function issueCaptainSessionOnSignIn(
  userId: string,
): Promise<{ sid: string } | null> {
  if (!isAuthUserUuid(userId)) return null;
  try {
    const preview = isVercelPreviewDeployment();
    const demo = await demoActorIsBlocked({ userId });
    if (captainSessionWritesSkipped({ preview, demo })) return null;

    const headerList = await headers();
    const geo = parseVercelGeo(headerList);
    const deviceLabel = deviceLabelFromUserAgent(headerList.get("user-agent"));
    const sid = randomUUID();
    const now = new Date();
    const previousSid = await readPreviousCaptainSessionSid(userId);

    const sendEmail = await withServiceDbTransaction(async (tx) => {
      // This client runs one query at a time. The three reads share one
      // statement instead of racing on the transaction connection.
      const snapshot = await tx.execute(sql`
        select
          (
            select ${profiles.createdAt}
            from ${profiles}
            where ${profiles.id} = ${userId}::uuid
          ) as created_at,
          (
            select count(*)::int
            from ${captainSessions}
            where ${captainSessions.userId} = ${userId}::uuid
          ) as prior,
          exists (
            select 1
            from ${captainSessions}
            where ${captainSessions.userId} = ${userId}::uuid
              and ${captainSessions.deviceLabel} = ${deviceLabel}
              and ${captainSessions.country} is not distinct from ${geo.country}::char(2)
          ) as known
      `);
      const [row] = rowsOf(snapshot);
      if (!row) throw new Error("session snapshot missing");
      const facts = signInSessionMailFactsFromRow(row);
      const notify = shouldSendNewDeviceEmail({
        priorSessionCount: facts.priorSessionCount,
        knownDeviceCountry: facts.knownDeviceCountry,
        skip: false,
        accountIsNew: isBrandNewCaptainAccount(facts.createdAt, now),
      });
      if (previousSid && previousSid !== sid) {
        await tx
          .update(captainSessions)
          .set({ revokedAt: now })
          .where(
            and(
              eq(captainSessions.id, previousSid),
              eq(captainSessions.userId, userId),
              isNull(captainSessions.revokedAt),
            ),
          );
      }
      await tx.insert(captainSessions).values({
        id: sid,
        userId,
        createdAt: now,
        lastSeenAt: now,
        deviceLabel,
        country: geo.country,
        city: geo.city,
      });
      return notify;
    });

    if (sendEmail) {
      scheduleServerAfter("auth.new_sign_in_email", () =>
        sendNewSignInEmail({
          userId,
          deviceLabel,
          city: geo.city,
          country: geo.country,
          at: now,
        }),
      );
    }
    return { sid };
  } catch (error) {
    logger.error("auth.session_issue_failed", {
      userId,
      message: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

async function sendNewSignInEmail(input: {
  userId: string;
  deviceLabel: string;
  city: string | null;
  country: string | null;
  at: Date;
}): Promise<void> {
  // Self-hosted installs send no mail; skip the lookup and stay quiet.
  if (isSovereign()) return;
  try {
    const [user] = await withServiceDb((db) =>
      db
        .select({
          email: users.email,
          name: users.name,
          timezone: profiles.timezone,
          displayName: profiles.displayName,
        })
        .from(users)
        .leftJoin(profiles, eq(profiles.id, users.id))
        .where(eq(users.id, input.userId))
        .limit(1),
    );
    if (!user?.email) return;
    const locale = await resolveAuthEmailLocale();
    const mail = buildNewSignInEmail({
      locale,
      deviceLabel: input.deviceLabel,
      city: input.city,
      country: input.country,
      timeLabel: formatSessionEmailTime(input.at, locale, user.timezone),
      sessionsUrl: `${captainAppOrigin()}/settings/security#active-sessions`,
      assetOrigin: captainEmailAssetOrigin(),
      greetingName: captainMailGreetingName({
        displayName: user.displayName,
        name: user.name,
      }),
    });
    const result = await sendCaptainEmail({
      to: user.email,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      actor: { userId: input.userId, email: user.email },
    });
    if (!handleNewSignInEmailResult(input.userId, result)) return;
    await withServiceDb((db) =>
      db.insert(captainSecurityMailSends).values({
        userId: input.userId,
        kind: "new_sign_in",
      }),
    );
  } catch (error) {
    logger.error("auth.new_sign_in_email_failed", {
      userId: input.userId,
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

export async function attachCaptainSessionOnSignIn(
  token: SessionJwtClaims,
  userId: string,
): Promise<void> {
  const issued = await issueCaptainSessionOnSignIn(userId);
  if (issued) {
    token.sid = issued.sid;
    token.sidSeenAt = Date.now();
  } else {
    delete token.sid;
  }
  token.sidRejected = false;
}

/** Reject a revoked or unknown sid. Touch last_seen at most every 5 minutes. */
export async function enforceCaptainSessionJwt(
  token: SessionJwtClaims,
  nowMs = Date.now(),
): Promise<void> {
  if (typeof token.sid !== "string" || token.sid.length === 0 || !token.sub) {
    return;
  }
  const status = isSessionSid(token.sid)
    ? await readCaptainSessionSidStatus(token.sid)
    : "missing";
  const verdict = classifySessionSid({
    sid: token.sid,
    lookup:
      status === "active"
        ? "row_active"
        : status === "revoked"
          ? "row_revoked"
          : status === "error"
            ? "error"
            : "row_missing",
  });
  if (verdict === "reject") {
    token.sidRejected = true;
    delete token.sub;
    return;
  }
  token.sidRejected = false;
  if (verdict !== "allow" || !token.sub || !isSessionSid(token.sid)) return;
  if (!lastSeenTouchDue(token.sidSeenAt, nowMs)) return;
  const sid = token.sid;
  const userId = token.sub;
  try {
    await touchCaptainSessionLastSeen(sid, userId, new Date(nowMs));
    token.sidSeenAt = nowMs;
  } catch (error) {
    logger.error("auth.session_last_seen_failed", {
      userId,
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

export async function listOwnCaptainSessions(
  userId: string,
  currentSid: string | null,
): Promise<CaptainSessionListItem[]> {
  const rows = await withServiceDb((db) =>
    db
      .select({
        id: captainSessions.id,
        userId: captainSessions.userId,
        deviceLabel: captainSessions.deviceLabel,
        city: captainSessions.city,
        country: captainSessions.country,
        createdAt: captainSessions.createdAt,
        lastSeenAt: captainSessions.lastSeenAt,
      })
      .from(captainSessions)
      .where(
        and(
          eq(captainSessions.userId, userId),
          isNull(captainSessions.revokedAt),
        ),
      )
      .orderBy(desc(captainSessions.lastSeenAt)),
  );
  const visible = sessionsVisibleToViewer(rows, userId);
  return visible
    .map((row) => ({
      id: row.id,
      deviceLabel: row.deviceLabel,
      city: row.city,
      country: row.country?.trim() || null,
      createdAt: row.createdAt.toISOString(),
      lastSeenAt: row.lastSeenAt.toISOString(),
      current: currentSid != null && row.id === currentSid,
    }))
    .sort((a, b) => Number(b.current) - Number(a.current));
}

/** Sign-out revokes this sid only. A missing row is fine. Errors propagate. */
export async function revokeCaptainSessionOnSignOut(
  userId: string,
  sid: string,
): Promise<void> {
  if (!isAuthUserUuid(userId) || !isSessionSid(sid)) return;
  await withServiceDb((db) =>
    db
      .update(captainSessions)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(captainSessions.id, sid),
          eq(captainSessions.userId, userId),
          isNull(captainSessions.revokedAt),
        ),
      ),
  );
}

/** Mark every active row revoked. Used when token_version already killed the JWTs. */
export async function revokeActiveCaptainSessions(
  db: CaptainDb,
  userId: string,
  now = new Date(),
): Promise<void> {
  await db
    .update(captainSessions)
    .set({ revokedAt: now })
    .where(
      and(
        eq(captainSessions.userId, userId),
        isNull(captainSessions.revokedAt),
      ),
    );
}

export async function revokeOwnCaptainSession(
  userId: string,
  sessionId: string,
  currentSid: string | null,
): Promise<"ok" | "current" | "not_found"> {
  if (!isSessionSid(sessionId)) return "not_found";
  if (currentSid && sessionId === currentSid) return "current";
  const updated = await withServiceDb((db) =>
    db
      .update(captainSessions)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(captainSessions.id, sessionId),
          eq(captainSessions.userId, userId),
          isNull(captainSessions.revokedAt),
        ),
      )
      .returning({ id: captainSessions.id }),
  );
  return updated.length > 0 ? "ok" : "not_found";
}

/**
 * Revoke every other row for this user and bump token_version.
 * When `keepSid` is set, that row must belong to the user and still be active,
 * otherwise nothing is bumped (this device must be able to stay signed in).
 */
export async function revokeOtherCaptainSessionsInTx(
  tx: CaptainDb,
  input: { userId: string; keepSid: string | null; now?: Date },
): Promise<{ tokenVersion: number } | null> {
  const now = input.now ?? new Date();
  if (input.keepSid) {
    if (!isSessionSid(input.keepSid)) return null;
    const [keep] = await tx
      .select({
        userId: captainSessions.userId,
        revokedAt: captainSessions.revokedAt,
      })
      .from(captainSessions)
      .where(eq(captainSessions.id, input.keepSid))
      .limit(1);
    if (!keep || keep.userId !== input.userId || keep.revokedAt) return null;
    await tx
      .update(captainSessions)
      .set({ revokedAt: now })
      .where(
        and(
          eq(captainSessions.userId, input.userId),
          ne(captainSessions.id, input.keepSid),
          isNull(captainSessions.revokedAt),
        ),
      );
    await tx
      .update(captainSessions)
      .set({ reissueUntil: revokeOthersReissueUntil(now) })
      .where(
        and(
          eq(captainSessions.id, input.keepSid),
          eq(captainSessions.userId, input.userId),
          isNull(captainSessions.revokedAt),
        ),
      );
  } else {
    await tx
      .update(captainSessions)
      .set({ revokedAt: now })
      .where(
        and(
          eq(captainSessions.userId, input.userId),
          isNull(captainSessions.revokedAt),
        ),
      );
  }
  const [bumped] = await tx
    .update(users)
    .set({ tokenVersion: sql`${users.tokenVersion} + 1` })
    .where(eq(users.id, input.userId))
    .returning({ tokenVersion: users.tokenVersion });
  if (!bumped) return null;
  return { tokenVersion: bumped.tokenVersion };
}

export async function revokeOtherCaptainSessions(input: {
  userId: string;
  keepSid: string | null;
}): Promise<{ tokenVersion: number } | null> {
  const result = await withServiceDbTransaction((tx) =>
    revokeOtherCaptainSessionsInTx(tx, input),
  );
  if (result) invalidateUserTokenVersionCache(input.userId);
  return result;
}

/** `tx.execute` is `{ rows }` on node-postgres and an array on neon. */
function rowsOf(result: unknown): Record<string, unknown>[] {
  if (Array.isArray(result)) return result as Record<string, unknown>[];
  if (result && typeof result === "object" && "rows" in result) {
    const rows = (result as { rows: unknown }).rows;
    if (Array.isArray(rows)) return rows as Record<string, unknown>[];
  }
  return [];
}

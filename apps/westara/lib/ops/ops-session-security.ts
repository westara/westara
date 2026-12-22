import "server-only";

import { and, count, desc, eq, gte, isNull } from "drizzle-orm";

import { revokeOtherCaptainSessionsInTx } from "@/lib/auth/captain-sessions";
import { invalidateUserTokenVersionCache } from "@/lib/auth/token-version";
import { getLatestCronRun } from "@/lib/cron/cron-run-audit";
import { withServiceDb, withServiceDbTransaction } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import {
  captainSecurityMailSends,
  captainSessions,
} from "@/lib/db/captain-sessions-schema";
import { householdMembers, households } from "@/lib/db/schema";
import { insertOperatorAudit } from "@/lib/ops/operator-audit";
import {
  approximateSessionPlace,
  type OpsSessionCount,
  type OpsSessionHealth,
  type OpsSessionRevealRow,
  readSessionCleanupHealth,
} from "@/lib/ops/ops-session-security-shared";

const NEW_SIGN_IN_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

type MemberRef = { userId: string; role: "owner" | "member" };

async function householdMembersFor(
  householdId: string,
): Promise<MemberRef[] | null> {
  return withServiceDb(async (db) => {
    const [household] = await db
      .select({ ownerId: households.ownerId })
      .from(households)
      .where(eq(households.id, householdId))
      .limit(1);
    if (!household) return null;

    const members = await db
      .select({ userId: householdMembers.userId })
      .from(householdMembers)
      .where(eq(householdMembers.householdId, householdId));

    const seen = new Set<string>();
    const people: MemberRef[] = [];
    const push = (userId: string, role: MemberRef["role"]) => {
      if (seen.has(userId)) return;
      seen.add(userId);
      people.push({ userId, role });
    };
    push(household.ownerId, "owner");
    for (const member of members) push(member.userId, "member");
    return people;
  });
}

export async function getHouseholdSessionCounts(
  householdId: string,
): Promise<OpsSessionCount[] | null> {
  const people = await householdMembersFor(householdId);
  if (!people) return null;

  return withServiceDb(async (db) => {
    const counts: OpsSessionCount[] = [];
    for (const person of people) {
      const [user] = await db
        .select({ lastSeenAt: users.lastSeenAt })
        .from(users)
        .where(eq(users.id, person.userId))
        .limit(1);
      const [active] = await db
        .select({ value: count() })
        .from(captainSessions)
        .where(
          and(
            eq(captainSessions.userId, person.userId),
            isNull(captainSessions.revokedAt),
          ),
        );
      counts.push({
        userId: person.userId,
        role: person.role,
        activeSessions: Number(active?.value ?? 0),
        lastSignInAt: user?.lastSeenAt?.toISOString() ?? null,
      });
    }
    return counts;
  });
}

export async function revealHouseholdUserSessions(input: {
  householdId: string;
  userId: string;
}): Promise<OpsSessionRevealRow[] | null> {
  const people = await householdMembersFor(input.householdId);
  if (!people?.some((person) => person.userId === input.userId)) return null;

  return withServiceDb(async (db) => {
    const rows = await db
      .select({
        id: captainSessions.id,
        deviceLabel: captainSessions.deviceLabel,
        city: captainSessions.city,
        country: captainSessions.country,
        createdAt: captainSessions.createdAt,
        lastSeenAt: captainSessions.lastSeenAt,
      })
      .from(captainSessions)
      .where(
        and(
          eq(captainSessions.userId, input.userId),
          isNull(captainSessions.revokedAt),
        ),
      )
      .orderBy(desc(captainSessions.lastSeenAt));
    return rows.map((row) => ({
      id: row.id,
      deviceLabel: row.deviceLabel,
      place: approximateSessionPlace(row.city, row.country),
      createdAt: row.createdAt.toISOString(),
      lastSeenAt: row.lastSeenAt.toISOString(),
    }));
  });
}

export async function revokeAllHouseholdUserSessions(input: {
  householdId: string;
  userId: string;
  audit: { actorUserId: string; reason: string };
}): Promise<{ revokedTokenVersion: number; revokedCount: number } | null> {
  const people = await householdMembersFor(input.householdId);
  if (!people?.some((person) => person.userId === input.userId)) return null;

  const result = await withServiceDbTransaction(async (tx) => {
    const [active] = await tx
      .select({ value: count() })
      .from(captainSessions)
      .where(
        and(
          eq(captainSessions.userId, input.userId),
          isNull(captainSessions.revokedAt),
        ),
      );
    const revokedCount = Number(active?.value ?? 0);
    const bumped = await revokeOtherCaptainSessionsInTx(tx, {
      userId: input.userId,
      keepSid: null,
    });
    if (!bumped) return null;
    await insertOperatorAudit(tx, {
      actorUserId: input.audit.actorUserId,
      action: "ops.tenant_sessions_revoked",
      entityType: "user",
      entityId: input.userId,
      metadata: {
        householdId: input.householdId,
        reason: input.audit.reason,
        revokedCount,
        tokenVersion: bumped.tokenVersion,
      },
    });
    return { revokedTokenVersion: bumped.tokenVersion, revokedCount };
  });

  if (result) invalidateUserTokenVersionCache(input.userId);
  return result;
}

export async function getOpsSessionHealth(
  now = new Date(),
): Promise<OpsSessionHealth> {
  const [lastRun, mailCount] = await Promise.all([
    getLatestCronRun("cron.sessions_cleanup"),
    withServiceDb(async (db) => {
      const since = new Date(now.getTime() - NEW_SIGN_IN_WINDOW_MS);
      const [row] = await db
        .select({ value: count() })
        .from(captainSecurityMailSends)
        .where(
          and(
            eq(captainSecurityMailSends.kind, "new_sign_in"),
            gte(captainSecurityMailSends.sentAt, since),
          ),
        );
      return Number(row?.value ?? 0);
    }),
  ]);

  const cleanup = readSessionCleanupHealth({
    createdAt: lastRun?.createdAt.toISOString() ?? null,
    metadata: lastRun?.metadata ?? null,
  });

  return {
    ...cleanup,
    newSignInMails7d: mailCount,
  };
}

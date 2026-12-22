/**
 * Family pool credits follow the household at charge time.
 * Skips when DATABASE_URL is unset. Synthetic captains only.
 */
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { getHouseholdAiMonthlyCreditsUsage } from "@/lib/captain/ai/ai-assistant";
import { withOwnerDb, withUserDb } from "@/lib/db";
import { auditLog, householdMembershipHistory } from "@/lib/db/domain-schema";
import { householdMembers } from "@/lib/db/schema";
import { aiMonthlyPeriodStart } from "@/lib/entitlements/catalog-shared";
import { ensurePersonalHousehold } from "@/lib/entitlements/household";
import { leaveHousehold } from "@/lib/household/member-actions";
import {
  deleteTestUser,
  registerEphemeralCaptain,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Mid-month UTC. Offsets from `aiMonthlyPeriodStart()` sit after "now" on the
 * 1st, leave clamps to the join, and the unstamped charge falls outside.
 * Only `Date` is faked so pool timeouts still run.
 */
const PINNED_NOW = new Date("2026-06-15T12:00:00.000Z");

async function insertChat(
  userId: string,
  createdAt: Date,
  credits: number,
  householdId?: string,
): Promise<void> {
  await withUserDb(userId, async (db) => {
    await db.insert(auditLog).values({
      userId,
      action: "ai_chat",
      entityType: "ai_conversations",
      createdAt,
      metadata: {
        provider: "xai",
        model: "grok-4.3",
        task: "chat",
        billedCredits: credits,
        ...(householdId ? { householdId } : {}),
      },
    });
  });
}

describe.skipIf(!hasDb)("Family AI pool membership windows", () => {
  const userIds: string[] = [];

  beforeAll(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(PINNED_NOW);
  });

  afterAll(async () => {
    try {
      for (const userId of userIds) {
        await deleteTestUser(userId);
      }
    } finally {
      vi.useRealTimers();
    }
  });

  async function sharedHousehold(label: string) {
    const owner = await registerEphemeralCaptain(`ai-pool-owner-${label}`);
    const member = await registerEphemeralCaptain(`ai-pool-member-${label}`);
    userIds.push(owner.id, member.id);
    const household = await ensurePersonalHousehold(owner.id, `Pool ${label}`);
    await ensurePersonalHousehold(member.id, `Solo ${label}`);
    return { owner, member, household };
  }

  it("join mid-month does not pull in usage from before the join", async () => {
    const { member, household } = await sharedHousehold("join");
    const start = aiMonthlyPeriodStart();
    const joinedAt = new Date(start.getTime() + 10 * DAY_MS);
    await insertChat(member.id, new Date(start.getTime() + 2 * DAY_MS), 40);
    await withOwnerDb(async (db) => {
      await db.insert(householdMembers).values({
        householdId: household.id,
        userId: member.id,
        role: "member",
        joinedAt,
      });
    });
    await insertChat(member.id, new Date(joinedAt.getTime() + DAY_MS), 11);

    expect(await getHouseholdAiMonthlyCreditsUsage(household.id)).toBe(11);
  });

  it("leave mid-month keeps credits charged while they were a member", async () => {
    const { member, household } = await sharedHousehold("leave");
    const start = aiMonthlyPeriodStart();
    const joinedAt = new Date(start.getTime() + DAY_MS);
    await withOwnerDb(async (db) => {
      await db.insert(householdMembers).values({
        householdId: household.id,
        userId: member.id,
        role: "member",
        joinedAt,
      });
    });
    await insertChat(member.id, new Date(joinedAt.getTime() + DAY_MS), 20);
    await insertChat(
      member.id,
      new Date(joinedAt.getTime() + 2 * DAY_MS),
      8,
      household.id,
    );

    await leaveHousehold({ userId: member.id, householdId: household.id });

    const [closed] = await withOwnerDb(async (db) =>
      db
        .select({
          joinedAt: householdMembershipHistory.joinedAt,
          leftAt: householdMembershipHistory.leftAt,
        })
        .from(householdMembershipHistory)
        .where(
          and(
            eq(householdMembershipHistory.householdId, household.id),
            eq(householdMembershipHistory.userId, member.id),
          ),
        ),
    );
    if (!closed) {
      throw new Error("closed membership window missing");
    }
    expect(closed.joinedAt.getTime()).toBe(joinedAt.getTime());
    expect(closed.leftAt.getTime()).toBeGreaterThanOrEqual(joinedAt.getTime());

    await insertChat(member.id, new Date(closed.leftAt.getTime() + 60_000), 50);

    expect(await getHouseholdAiMonthlyCreditsUsage(household.id)).toBe(28);
  });

  it("a member for the whole month keeps every charge to this pool", async () => {
    const { member, household } = await sharedHousehold("stable");
    const start = aiMonthlyPeriodStart();
    await withOwnerDb(async (db) => {
      await db.insert(householdMembers).values({
        householdId: household.id,
        userId: member.id,
        role: "member",
        joinedAt: new Date(start.getTime() - DAY_MS),
      });
    });
    await insertChat(member.id, new Date(start.getTime() + 3 * DAY_MS), 12);
    await insertChat(
      member.id,
      new Date(start.getTime() + 4 * DAY_MS),
      6,
      household.id,
    );
    await insertChat(
      member.id,
      new Date(start.getTime() + 5 * DAY_MS),
      30,
      "00000000-0000-4000-8000-000000000099",
    );

    expect(await getHouseholdAiMonthlyCreditsUsage(household.id)).toBe(18);
  });
});

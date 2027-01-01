/**
 * „Später“ and the closed trial note belong to the captain, not to a browser.
 * Runs against Postgres; skips unless DATABASE_URL is a local one (CI
 * has one). Synthetic captains only, removed in afterAll.
 */
import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";

import {
  dismissSignupTrialReminder,
  loadSignupTrialReminder,
} from "@/lib/billing/signup-trial-reminder";
import {
  applySetupChecklistAction,
  getSetupChecklistPrefs,
} from "@/lib/captain/bridge/setup-checklist-prefs";
import { withServiceDb } from "@/lib/db";
import { profiles, userSettings, users } from "@/lib/db/auth-schema";
import {
  assertE2eDatabaseSafe,
  isLocalPostgresHost,
} from "@/lib/db/e2e-database-guard-shared";

vi.mock("next/cache", () => ({
  revalidateTag: () => undefined,
  revalidatePath: () => undefined,
  unstable_cache: (fn: unknown) => fn,
}));

const hasLocalDb = isLocalPostgresHost(process.env.DATABASE_URL?.trim() ?? "");

describe.skipIf(!hasLocalDb)("onboarding state per captain", () => {
  const created: string[] = [];

  async function seedCaptain(): Promise<string> {
    assertE2eDatabaseSafe(process.env);
    const id = await withServiceDb(async (db) => {
      const [user] = await db
        .insert(users)
        .values({
          email: `onboarding-${randomUUID().slice(0, 8)}@example.test`,
          name: "Onboarding Test",
          emailVerified: new Date(),
        })
        .returning({ id: users.id });
      if (!user) throw new Error("user insert failed");
      await db.insert(profiles).values({ id: user.id, displayName: "Test" });
      await db.insert(userSettings).values({ userId: user.id });
      return user.id;
    });
    created.push(id);
    return id;
  }

  const skipped = async (userId: string) =>
    (await getSetupChecklistPrefs(userId)).skippedSteps;

  afterAll(async () => {
    if (created.length === 0) return;
    await withServiceDb((db) =>
      db.delete(users).where(inArray(users.id, created)),
    );
  });

  it("shows a skip, and its way back, to every device of the captain", async () => {
    const captain = await seedCaptain();
    const other = await seedCaptain();
    expect(await skipped(captain)).toBeNull();

    await applySetupChecklistAction(captain, {
      action: "skip",
      stepId: "plan-budget",
    });
    await applySetupChecklistAction(captain, {
      action: "skip",
      stepId: "plan-budget",
    });
    expect(await skipped(captain)).toEqual(["plan-budget"]);
    expect(await skipped(other)).toBeNull();

    await applySetupChecklistAction(captain, {
      action: "unskip",
      stepId: "plan-budget",
    });
    expect(await skipped(captain)).toEqual([]);
  });

  it("keeps both skips when two devices write at once", async () => {
    const captain = await seedCaptain();
    await Promise.all(
      (["plan-budget", "fetch-activity", "btc-watch"] as const).map((stepId) =>
        applySetupChecklistAction(captain, { action: "skip", stepId }),
      ),
    );
    expect((await skipped(captain))?.sort()).toEqual([
      "btc-watch",
      "fetch-activity",
      "plan-budget",
    ]);
  });

  it("takes one browser's older list over, and only while none is stored", async () => {
    const captain = await seedCaptain();
    await applySetupChecklistAction(captain, {
      action: "adopt-skips",
      stepIds: ["plan-budget"],
    });
    await applySetupChecklistAction(captain, {
      action: "adopt-skips",
      stepIds: ["btc-watch"],
    });
    expect(await skipped(captain)).toEqual(["plan-budget"]);
  });

  it("shows the trial note from Day 27 and keeps it closed for good", async () => {
    const captain = await seedCaptain();
    const other = await seedCaptain();
    const trial = {
      billingMode: "trial",
      trialEndsAt: "2026-03-07T11:00:00.000Z",
    } as Parameters<typeof loadSignupTrialReminder>[1];
    const day26 = new Date("2026-02-27T12:00:00.000Z");
    const day27 = new Date("2026-02-28T12:00:00.000Z");

    expect(await loadSignupTrialReminder(captain, trial, day26)).toBeNull();
    expect(await loadSignupTrialReminder(captain, trial, day27)).toEqual({
      endsOn: "2026-03-07",
    });

    await dismissSignupTrialReminder(captain);
    expect(await loadSignupTrialReminder(captain, trial, day27)).toBeNull();
    expect(await loadSignupTrialReminder(other, trial, day27)).not.toBeNull();
  });
});

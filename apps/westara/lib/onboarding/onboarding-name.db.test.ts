/**
 * Finishing the setup without a name must not wipe one given meanwhile, by
 * Google, Apple or the profile page. Skips when DATABASE_URL is unset.
 */
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";

import { ensureCaptainProfileShell } from "@/lib/captain/profile/ensure-captain-profile";
import { PLACEHOLDER_DISPLAY_NAME } from "@/lib/captain/profile/placeholder-name-shared";
import { withServiceDb } from "@/lib/db";
import { profiles, users } from "@/lib/db/auth-schema";
import { householdBilling, households } from "@/lib/db/schema";
import { completeOnboarding } from "@/lib/onboarding/onboarding-service";

vi.mock("next/cache", async (original) => ({
  ...(await original<object>()),
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

describe.skipIf(!hasDb)("the name at the end of the setup", () => {
  const ids: string[] = [];

  async function finish(before: string, sent: string) {
    const [user] = await withServiceDb((db) =>
      db
        .insert(users)
        .values({
          email: `vitest-name-${randomUUID()}@example.com`,
          emailVerified: new Date(),
        })
        .returning({ id: users.id }),
    );
    if (!user) throw new Error("expected a row");
    ids.push(user.id);
    await ensureCaptainProfileShell(user.id, { displayName: before });
    await completeOnboarding(user.id, {
      profile: {
        displayName: sent,
        baseCurrency: "EUR",
        timezone: "Europe/Berlin",
      },
      portfolioChoice: "fresh",
    });
    const [profile] = await withServiceDb((db) =>
      db
        .select({
          name: profiles.displayName,
          done: profiles.onboardingCompletedAt,
        })
        .from(profiles)
        .where(eq(profiles.id, user.id)),
    );
    expect(profile?.done).not.toBeNull();
    return profile?.name;
  }

  afterAll(async () => {
    if (ids.length === 0) return;
    await withServiceDb(async (db) => {
      const owned = db
        .select({ id: households.id })
        .from(households)
        .where(inArray(households.ownerId, ids));
      await db
        .delete(householdBilling)
        .where(inArray(householdBilling.householdId, owned));
      await db.delete(users).where(inArray(users.id, ids));
    });
  });

  it("keeps the name Google or Apple gave", async () => {
    expect(await finish("Mia Berg", PLACEHOLDER_DISPLAY_NAME)).toBe("Mia Berg");
  });

  it("still saves a name typed in the setup", async () => {
    expect(await finish("Mia Berg", "Mia")).toBe("Mia");
  });
});

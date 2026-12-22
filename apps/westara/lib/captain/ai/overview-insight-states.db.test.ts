/**
 * Integration: Übersicht fact state (migration 0150) and the phrasing cap row
 * under FORCE RLS. Skips when DATABASE_URL is unset. Synthetic captains
 * "Mara" and "Tom" only.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({ after: (fn: () => unknown) => fn() }));

const hasDb = Boolean(process.env.DATABASE_URL?.trim());
const DAY = 24 * 60 * 60 * 1000;

describe.skipIf(!hasDb)("overview_insight_states (0150) + phrasing cap", () => {
  let mara: { id: string };
  let tom: { id: string };

  beforeAll(async () => {
    const { registerEphemeralCaptain } = await import(
      "@/test/db/integration-helpers"
    );
    mara = await registerEphemeralCaptain("p3-mara");
    tom = await registerEphemeralCaptain("p3-tom");
  }, 60_000);

  afterAll(async () => {
    if (!hasDb) return;
    const { deleteTestUser } = await import("@/test/db/integration-helpers");
    for (const id of [mara?.id, tom?.id]) {
      if (id) await deleteTestUser(id).catch(() => undefined);
    }
  });

  it("RLS: Tom can't read or change Mara's rows", async () => {
    const { writeOverviewFactStates, loadOverviewFactStates } = await import(
      "@/lib/captain/ai/overview-insight-states"
    );
    const { withUserDb } = await import("@/lib/db");
    const { overviewInsightStates } = await import("@/lib/db/domain-schema");
    const { eq } = await import("drizzle-orm");

    await writeOverviewFactStates(mara.id, "me", {
      action: "seen",
      factIds: ["cat-0000aaaa"],
    });
    expect(
      await loadOverviewFactStates(mara.id, "me", ["cat-0000aaaa"]),
    ).toHaveLength(1);

    const seenByTom = await withUserDb(tom.id, (db) =>
      db
        .select({ id: overviewInsightStates.id })
        .from(overviewInsightStates)
        .where(eq(overviewInsightStates.userId, mara.id)),
    );
    expect(seenByTom).toEqual([]);

    const updated = await withUserDb(tom.id, (db) =>
      db
        .update(overviewInsightStates)
        .set({ hiddenUntil: new Date() })
        .where(eq(overviewInsightStates.userId, mara.id))
        .returning({ id: overviewInsightStates.id }),
    );
    expect(updated).toEqual([]);

    await expect(
      withUserDb(tom.id, (db) =>
        db.insert(overviewInsightStates).values({
          userId: mara.id,
          scopeKey: "me",
          factId: "cat-0000bbbb",
        }),
      ),
    ).rejects.toThrow();
  });

  it("unique (user, scope, fact): a second insert fails, upserts merge", async () => {
    const { writeOverviewFactStates } = await import(
      "@/lib/captain/ai/overview-insight-states"
    );
    const { withUserDb } = await import("@/lib/db");
    const { overviewInsightStates } = await import("@/lib/db/domain-schema");

    await writeOverviewFactStates(mara.id, "all", {
      action: "seen",
      factIds: ["sub-0000cccc"],
    });
    await expect(
      withUserDb(mara.id, (db) =>
        db.insert(overviewInsightStates).values({
          userId: mara.id,
          scopeKey: "all",
          factId: "sub-0000cccc",
        }),
      ),
    ).rejects.toThrow();
    // Same fact in another scope is a separate row.
    const other = await writeOverviewFactStates(mara.id, "me", {
      action: "seen",
      factIds: ["sub-0000cccc"],
    });
    expect(other).toHaveLength(1);
  });

  it("move → B1 (moved_at once), hide → 14 days, seen keeps first_seen_at", async () => {
    const { writeOverviewFactStates } = await import(
      "@/lib/captain/ai/overview-insight-states"
    );
    const t0 = new Date("2026-10-08T08:00:00Z");
    const [seen] = await writeOverviewFactStates(
      mara.id,
      "me",
      { action: "seen", factIds: ["top-0000dddd"] },
      t0,
    );
    expect(seen?.firstSeenAt).toBe(t0.toISOString());
    const t1 = new Date(t0.getTime() + 60_000);
    const [moved] = await writeOverviewFactStates(
      mara.id,
      "me",
      { action: "move", factIds: ["top-0000dddd"] },
      t1,
    );
    expect(moved?.movedAt).toBe(t1.toISOString());
    expect(moved?.firstSeenAt).toBe(t0.toISOString());
    const [movedAgain] = await writeOverviewFactStates(
      mara.id,
      "me",
      { action: "move", factIds: ["top-0000dddd"] },
      new Date(t1.getTime() + 60_000),
    );
    expect(movedAgain?.movedAt).toBe(t1.toISOString());
    const [hidden] = await writeOverviewFactStates(
      mara.id,
      "me",
      { action: "hide", factIds: ["top-0000dddd"] },
      t1,
    );
    expect(Date.parse(hidden?.hiddenUntil ?? "")).toBe(t1.getTime() + 14 * DAY);
  });

  it("prunes this user's rows untouched for 60 days on write", async () => {
    const { writeOverviewFactStates, loadOverviewFactStates } = await import(
      "@/lib/captain/ai/overview-insight-states"
    );
    const now = new Date();
    await writeOverviewFactStates(
      mara.id,
      "me",
      { action: "hide", factIds: ["cat-0000eeee"] },
      new Date(now.getTime() - 61 * DAY),
    );
    await writeOverviewFactStates(
      tom.id,
      "me",
      { action: "hide", factIds: ["cat-0000eeee"] },
      new Date(now.getTime() - 61 * DAY),
    );
    await writeOverviewFactStates(
      mara.id,
      "me",
      { action: "seen", factIds: ["cat-0000ffff"] },
      now,
    );
    expect(
      await loadOverviewFactStates(mara.id, "me", ["cat-0000eeee"]),
    ).toEqual([]);
    // Tom's old row is untouched by Mara's write.
    expect(
      await loadOverviewFactStates(tom.id, "me", ["cat-0000eeee"]),
    ).toHaveLength(1);
  });

  it("phrasing cap: one claim per user + scope per 24 h, across sessions", async () => {
    const { claimOverviewPhrasingAttempt } = await import(
      "@/lib/captain/ai/overview-insights-phrasing"
    );
    const t0 = new Date();
    expect(
      await claimOverviewPhrasingAttempt({
        userId: mara.id,
        scopeKey: "all",
        fingerprint: "f1",
        now: t0,
      }),
    ).toBe(true);
    // Second device / session within the window, even with new facts.
    expect(
      await claimOverviewPhrasingAttempt({
        userId: mara.id,
        scopeKey: "all",
        fingerprint: "f2",
        now: new Date(t0.getTime() + 60 * 60 * 1000),
      }),
    ).toBe(false);
    // Another scope and another user are separate.
    expect(
      await claimOverviewPhrasingAttempt({
        userId: mara.id,
        scopeKey: "me",
        fingerprint: "f1",
        now: t0,
      }),
    ).toBe(true);
    expect(
      await claimOverviewPhrasingAttempt({
        userId: tom.id,
        scopeKey: "all",
        fingerprint: "f1",
        now: t0,
      }),
    ).toBe(true);
    // After 24 h the next attempt may run.
    expect(
      await claimOverviewPhrasingAttempt({
        userId: mara.id,
        scopeKey: "all",
        fingerprint: "f3",
        now: new Date(t0.getTime() + DAY + 1000),
      }),
    ).toBe(true);
  });
});

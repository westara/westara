import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getApiUserId: vi.fn(),
  getFamilyWealthSetupSnapshot: vi.fn(),
  getCaptainFocus: vi.fn(),
  getGettingStartedChromeDays: vi.fn(),
  withServiceDb: vi.fn(),
  getEntitlementsForUser: vi.fn(),
  getSetupChecklistPrefs: vi.fn(),
  recordSetupCoreComplete: vi.fn(),
  applySetupChecklistAction: vi.fn(),
  allResolved: { value: false },
}));

vi.mock("@/lib/auth/session", () => ({
  getApiUserId: () => mocks.getApiUserId(),
}));
vi.mock("@/lib/captain/core/family-wealth-onboarding", () => ({
  getFamilyWealthSetupSnapshot: mocks.getFamilyWealthSetupSnapshot,
}));
vi.mock("@/lib/captain/profile/user-settings", () => ({
  getCaptainFocus: mocks.getCaptainFocus,
}));
vi.mock("@/lib/ops/platform-activation-settings", () => ({
  getGettingStartedChromeDays: mocks.getGettingStartedChromeDays,
}));
vi.mock("@/lib/db", () => ({
  withServiceDb: mocks.withServiceDb,
}));
vi.mock("@/lib/entitlements/resolve", () => ({
  getEntitlementsForUser: mocks.getEntitlementsForUser,
}));
vi.mock("@/lib/captain/bridge/setup-checklist-prefs", () => ({
  applySetupChecklistAction: mocks.applySetupChecklistAction,
  getSetupChecklistPrefs: mocks.getSetupChecklistPrefs,
  recordSetupCoreComplete: mocks.recordSetupCoreComplete,
}));
vi.mock(
  "@/lib/captain/bridge/bridge-activation-checklist-shared",
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import("@/lib/captain/bridge/bridge-activation-checklist-shared")
      >();
    return {
      ...actual,
      buildActivationChecklist: () => ({
        allResolved: mocks.allResolved.value,
      }),
    };
  },
);

import { GET, POST } from "@/app/api/bridge/setup-progress/route";

const prefs = (coreCompletedAt: string | null) => ({
  dismissed: false,
  completionSeen: false,
  cardSeen: false,
  reopenCount: 0,
  ctaSteps: [],
  coreCompletedAt,
  skippedSteps: null,
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.allResolved.value = false;
  mocks.getApiUserId.mockResolvedValue("user-1");
  mocks.getFamilyWealthSetupSnapshot.mockResolvedValue({ hasPortfolio: true });
  mocks.getCaptainFocus.mockResolvedValue("unified");
  mocks.getGettingStartedChromeDays.mockResolvedValue(14);
  mocks.withServiceDb.mockResolvedValue(null);
  mocks.getEntitlementsForUser.mockResolvedValue(null);
  mocks.recordSetupCoreComplete.mockResolvedValue(undefined);
});

describe("GET /api/bridge/setup-progress", () => {
  it("takes the setup stamp from the prefs it loads, not a second read (2026-12-22)", async () => {
    mocks.getSetupChecklistPrefs.mockResolvedValue(
      prefs("2026-11-01T08:00:00.000Z"),
    );
    const stamped = (await (await GET()).json()) as {
      snapshot: { setupCoreCompleted?: boolean };
    };
    expect(stamped.snapshot.setupCoreCompleted).toBe(true);

    mocks.getSetupChecklistPrefs.mockResolvedValue(prefs(null));
    const fresh = (await (await GET()).json()) as {
      snapshot: { setupCoreCompleted?: boolean };
    };
    expect(fresh.snapshot.setupCoreCompleted).toBe(false);
  });

  it("does not write on every page once the finish is stamped", async () => {
    mocks.allResolved.value = true;
    mocks.getSetupChecklistPrefs.mockResolvedValue(
      prefs("2026-11-01T08:00:00.000Z"),
    );

    const res = await GET();
    const body = (await res.json()) as { setup: { coreCompletedAt: string } };

    expect(res.status).toBe(200);
    expect(mocks.recordSetupCoreComplete).not.toHaveBeenCalled();
    expect(mocks.getSetupChecklistPrefs).toHaveBeenCalledTimes(1);
    expect(body.setup.coreCompletedAt).toBe("2026-11-01T08:00:00.000Z");
  });

  it("stamps the finish once and returns the stamped prefs", async () => {
    mocks.allResolved.value = true;
    mocks.getSetupChecklistPrefs
      .mockResolvedValueOnce(prefs(null))
      .mockResolvedValueOnce(prefs("2026-12-12T20:00:00.000Z"));

    const res = await GET();
    const body = (await res.json()) as { setup: { coreCompletedAt: string } };

    expect(mocks.recordSetupCoreComplete).toHaveBeenCalledWith("user-1");
    expect(mocks.getSetupChecklistPrefs).toHaveBeenCalledTimes(2);
    expect(body.setup.coreCompletedAt).toBe("2026-12-12T20:00:00.000Z");
  });

  it("does not stamp while core steps are open", async () => {
    mocks.getSetupChecklistPrefs.mockResolvedValue(prefs(null));

    const res = await GET();
    const body = (await res.json()) as { setup: { coreCompletedAt: null } };

    expect(mocks.recordSetupCoreComplete).not.toHaveBeenCalled();
    expect(body.setup.coreCompletedAt).toBeNull();
  });

  it("fails the request when the prefs cannot be read", async () => {
    mocks.getSetupChecklistPrefs.mockRejectedValue(new Error("db down"));
    const res = await GET();
    expect(res.status).toBe(500);
  });
});

describe("POST /api/bridge/setup-progress", () => {
  const post = (body: unknown) =>
    POST(
      new Request("http://localhost/api/bridge/setup-progress", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    );

  it.each([
    { action: "skip", stepId: "plan-budget" },
    { action: "unskip", stepId: "plan-budget" },
    { action: "adopt-skips", stepIds: ["plan-budget", "btc-watch"] },
  ])("stores $action for the signed-in captain", async (body) => {
    const res = await post(body);
    expect(res.status).toBe(200);
    expect(mocks.applySetupChecklistAction).toHaveBeenCalledWith(
      "user-1",
      body,
    );
  });

  it.each([
    { action: "skip" },
    { action: "skip", stepId: "nope" },
    { action: "adopt-skips", stepIds: [] },
    { action: "adopt-skips", stepIds: ["nope"] },
  ])("refuses %j", async (body) => {
    const res = await post(body);
    expect(res.status).toBe(400);
    expect(mocks.applySetupChecklistAction).not.toHaveBeenCalled();
  });

  it("needs a signed-in captain", async () => {
    mocks.getApiUserId.mockResolvedValue(null);
    const res = await post({ action: "skip", stepId: "plan-budget" });
    expect(res.status).toBe(401);
    expect(mocks.applySetupChecklistAction).not.toHaveBeenCalled();
  });
});

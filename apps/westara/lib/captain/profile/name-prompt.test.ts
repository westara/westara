import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  displayName: "",
  completedAt: "2026-12-01T00:00:00Z" as string | null,
  signInAt: 0,
  dismissed: false,
  demo: false,
}));

vi.mock("@/lib/auth/session", () => ({
  getSession: async () => ({ signInAt: state.signInAt }),
}));
vi.mock("@/lib/captain/profile", () => ({
  getCaptainProfile: async () => ({ displayName: state.displayName }),
}));
vi.mock("@/lib/captain/whats-new/whats-new-service", () => ({
  hasDismissedNotice: async () => state.dismissed,
}));
vi.mock("@/lib/demo/demo-mail-actor", () => ({
  demoActorIsBlocked: async () => state.demo,
}));
vi.mock("@/lib/onboarding/onboarding-service", () => ({
  getOnboardingStatus: async () => ({ completedAt: state.completedAt }),
}));

const { captainNeedsName, shouldAskForName } = await import(
  "@/lib/captain/profile/name-prompt"
);

beforeEach(() => {
  Object.assign(state, {
    displayName: "",
    completedAt: "2026-12-01T00:00:00Z",
    signInAt: Date.parse("2026-12-01T00:00:00Z") - 60_000,
    dismissed: false,
    demo: false,
  });
});

describe("shouldAskForName", () => {
  it("waits for the first account or booking on the first visit", async () => {
    expect(await shouldAskForName("u1", false)).toBe(false);
    expect(await shouldAskForName("u1", true)).toBe(true);
  });

  it("asks from the second sign-in on", async () => {
    state.signInAt = Date.parse("2026-12-02T00:00:00Z");
    expect(await shouldAskForName("u1", false)).toBe(true);
  });

  it.each([
    ["during onboarding", { completedAt: null }],
    ["after a no", { dismissed: true }],
    ["in the demo", { demo: true }],
  ])("never asks %s", async (_when, change) => {
    Object.assign(state, change);
    expect(await shouldAskForName("u1", true)).toBe(false);
  });
});

describe("captainNeedsName", () => {
  it("only without a name of their own", async () => {
    expect(await captainNeedsName("u1")).toBe(true);
    state.displayName = "Mia";
    expect(await captainNeedsName("u1")).toBe(false);
  });
});

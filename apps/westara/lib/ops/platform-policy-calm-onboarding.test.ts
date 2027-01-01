import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  mode: "saas" as "saas" | "sovereign",
  stored: undefined as boolean | null | undefined,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/deployment/mode", () => ({
  getDeploymentMode: () => state.mode,
  isSaaS: () => state.mode === "saas",
  isSovereign: () => state.mode === "sovereign",
}));
vi.mock("@/lib/ops/platform-runtime-settings", () => ({
  // `undefined`: settings never loaded. `null`: loaded, Ops set nothing.
  peekPlatformRuntimeSettings: () =>
    state.stored === undefined
      ? null
      : { flags: { calmOnboardingEnabled: state.stored } },
}));

import { policyCalmOnboardingEnabled } from "@/lib/ops/platform-policy";

beforeEach(() => {
  Object.assign(state, { mode: "saas", stored: undefined });
});

describe("calm sign-up default", () => {
  it.each([undefined, null])(
    "is on in the hosted app (stored: %s)",
    (stored) => {
      state.stored = stored;
      expect(policyCalmOnboardingEnabled()).toBe(true);
    },
  );

  it("is off for self-hosted, which has no Ops page to turn it off", () => {
    state.mode = "sovereign";
    expect(policyCalmOnboardingEnabled()).toBe(false);
  });

  it.each(["saas", "sovereign"] as const)("obeys Ops (%s)", (mode) => {
    state.mode = mode;
    state.stored = false;
    expect(policyCalmOnboardingEnabled()).toBe(false);
    state.stored = true;
    expect(policyCalmOnboardingEnabled()).toBe(true);
  });
});

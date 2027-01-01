import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  calm: false,
  wizard: false,
  mcp: true as boolean | null,
  saas: true,
  settings: null as Error | null,
}));

vi.mock("@/lib/deployment/mode", () => ({ isSaaS: () => state.saas }));

vi.mock("@/lib/ops/platform-policy", () => ({
  policyCalmOnboardingEnabled: () => state.calm,
}));
vi.mock("@/lib/ops/platform-runtime-settings", () => ({
  withPlatformPolicy: async <T>(read: () => T) => {
    if (state.settings) throw state.settings;
    return read();
  },
}));
vi.mock("@/lib/onboarding/preference-wizard-shared", () => ({
  isPreferenceWizardEnabled: () => state.wizard,
}));
vi.mock("@/lib/captain/mcp/mcp-flags", () => ({
  isMcpConnectorEnabled: async () => {
    if (state.mcp === null) throw new Error("setting away");
    return state.mcp;
  },
}));

import { offersCalmAssistantCard } from "@/lib/onboarding/calm-onboarding-landing";
import {
  isCalmOnboardingEnabled,
  opensOnboardingPage,
} from "@/lib/onboarding/calm-onboarding-switch";

beforeEach(() => {
  Object.assign(state, {
    calm: false,
    wizard: false,
    mcp: true,
    saas: true,
    settings: null,
  });
});

describe("calm sign-up switch", () => {
  it("follows the Ops switch", async () => {
    expect(await isCalmOnboardingEnabled()).toBe(false);
    expect(await opensOnboardingPage()).toBe(false);
    state.calm = true;
    expect(await isCalmOnboardingEnabled()).toBe(true);
    expect(await opensOnboardingPage()).toBe(true);
  });

  it("keeps the default when the settings cannot be read", async () => {
    state.settings = new Error("database away");
    expect(await isCalmOnboardingEnabled()).toBe(true);
    expect(await opensOnboardingPage()).toBe(true);
    state.saas = false;
    expect(await isCalmOnboardingEnabled()).toBe(false);
    expect(await opensOnboardingPage()).toBe(false);
  });

  it("does not touch the older wizard switch", async () => {
    state.wizard = true;
    expect(await isCalmOnboardingEnabled()).toBe(false);
    expect(await opensOnboardingPage()).toBe(true);
  });

  it("offers the assistant card only while the connector is on", async () => {
    expect(await offersCalmAssistantCard()).toBe(false);
    state.calm = true;
    expect(await offersCalmAssistantCard()).toBe(true);
    state.mcp = false;
    expect(await offersCalmAssistantCard()).toBe(false);
    // Not worth a broken dashboard when the setting cannot be read.
    state.mcp = null;
    expect(await offersCalmAssistantCard()).toBe(false);
  });
});

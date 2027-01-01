/**
 * No-key message: self-hosted (sovereign) never shows the Cloud Pro upsell,
 * SaaS keeps its message unchanged. Synthetic fixtures only.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let sovereign = false;

vi.mock("@/lib/db", () => ({
  withUserDb: vi.fn(),
  withServiceDb: vi.fn(),
  withServiceDbTransaction: vi.fn(),
}));
vi.mock("@/lib/deployment/mode", () => ({
  isSaaS: () => !sovereign,
  isSovereign: () => sovereign,
}));
vi.mock("@/lib/captain/profile/user-settings", () => ({
  getXaiIntegrationSettings: vi.fn(async () => ({ apiKey: null })),
}));
vi.mock("@/lib/entitlements/resolve", () => ({
  getEntitlementsForUser: vi.fn(async () => null),
}));
vi.mock("@/lib/entitlements/enforce", () => ({
  assertPrimaryHouseholdFeature: vi.fn(async () => {}),
  assertPrimaryHouseholdAiMonthlyBudget: vi.fn(async () => {}),
  resolveDataScopeHouseholdEntitlements: vi.fn(async () => null),
}));
vi.mock("@/lib/ops/platform-policy", () => ({
  policyPlatformGrokEnabled: () => true,
}));
vi.mock("@/lib/ops/platform-runtime-settings", () => ({
  withPlatformPolicy: async (fn: () => unknown) => fn(),
}));

import {
  noXaiKeyMessage,
  requireXaiApiKey,
  requireXaiApiKeyForScope,
} from "@/lib/captain/ai/ai-assistant";
import { classifyXaiErrorMessage } from "@/lib/captain/integrations/xai-integration-shared";

const SELF_HOSTED =
  "No xAI API key configured. Built-in AI is turned off on self-hosted installs – connect your own AI client via MCP instead.";
const CLOUD =
  "No xAI API key configured. Upgrade to Pro for included Grok, or check status under Integrations → AI.";

beforeEach(() => {
  vi.stubEnv("XAI_API_KEY", "");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("noXaiKeyMessage", () => {
  it("sovereign: self-hosted wording, no Pro/upgrade", () => {
    sovereign = true;
    const msg = noXaiKeyMessage();
    expect(msg).toBe(SELF_HOSTED);
    expect(msg).not.toMatch(/Pro|Upgrade|Cloud/);
    expect(classifyXaiErrorMessage(msg)).toBe("no_key");
  });

  it("SaaS: Cloud message unchanged", () => {
    sovereign = false;
    expect(noXaiKeyMessage()).toBe(CLOUD);
    expect(classifyXaiErrorMessage(CLOUD)).toBe("no_key");
  });
});

describe("no-key errors", () => {
  it("requireXaiApiKey, sovereign", async () => {
    sovereign = true;
    await expect(requireXaiApiKey("user-mara")).rejects.toThrow(SELF_HOSTED);
  });

  it("requireXaiApiKey, SaaS", async () => {
    sovereign = false;
    await expect(requireXaiApiKey("user-mara")).rejects.toThrow(CLOUD);
  });

  it("requireXaiApiKeyForScope, sovereign", async () => {
    sovereign = true;
    const err = await requireXaiApiKeyForScope("user-mara", {
      includesOtherMembers: false,
    }).catch((e: unknown) => e);
    expect((err as Error).message).toBe(SELF_HOSTED);
    expect((err as Error).message).not.toMatch(/Pro|Upgrade/);
  });

  it("requireXaiApiKeyForScope, SaaS", async () => {
    sovereign = false;
    await expect(
      requireXaiApiKeyForScope("user-mara", { includesOtherMembers: false }),
    ).rejects.toThrow(CLOUD);
  });
});

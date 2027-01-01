/**
 * Card 363901312: self-hosted (sovereign) turns built-in AI fully off.
 * Ignores XAI_API_KEY, ignores stored personal keys, skips automatic Grok,
 * skips Radar pulse cron, refuses save-AI-key PATCH, and returns non-upsell
 * 403 on AI routes. Synthetic fixtures only.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  sovereign: true,
  storedKey: "xai-stored-personal-key-1234567890",
}));

vi.mock("@/lib/db", () => ({
  withUserDb: vi.fn(),
  withServiceDb: vi.fn(),
  withServiceDbTransaction: vi.fn(),
  withOwnerDb: vi.fn(),
}));
vi.mock("@/lib/deployment/mode", () => ({
  isSaaS: () => !state.sovereign,
  isSovereign: () => state.sovereign,
}));
vi.mock("@/lib/captain/profile/user-settings", () => ({
  getXaiIntegrationSettings: vi.fn(async () => ({
    apiKey: state.storedKey,
    modelOverride: null,
  })),
  patchXaiIntegrationSettings: vi.fn(async () => {}),
  getUserLocale: vi.fn(async () => "en"),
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
vi.mock("@/lib/auth/session", () => ({
  getApiUserId: vi.fn(async () => "user-selfhost"),
}));
vi.mock("@/lib/db/cron-queries", () => ({
  listWatchlistPulseCandidates: vi.fn(async () => {
    throw new Error(
      "listWatchlistPulseCandidates must not run in sovereign mode",
    );
  }),
}));

import { POST as postAiChat } from "@/app/api/ai/chat/route";
import { POST as postAiInsights } from "@/app/api/ai/insights/route";
import { POST as postBudgetAi } from "@/app/api/ai/intelligence/budget/route";
import { POST as postStockAi } from "@/app/api/ai/intelligence/stock/route";
import { GET as getAiRecap } from "@/app/api/ai/recap/route";
import { POST as postHelpAsk } from "@/app/api/help/ask/route";
import { PATCH as patchXaiSettings } from "@/app/api/settings/integrations/xai/route";
import { POST as postXaiTest } from "@/app/api/settings/integrations/xai/test/route";
import {
  isXaiConfigured,
  isXaiConfiguredForUser,
  isXaiEnvConfigured,
  noXaiKeyMessage,
  requireXaiApiKey,
  requireXaiApiKeyForScope,
  resolveXaiKeyForScope,
  resolveXaiKeySource,
} from "@/lib/captain/ai/ai-assistant";
import { skipAutomaticAiInsights } from "@/lib/captain/ai/ai-auto-insights-gate";
import { classifyXaiErrorMessage } from "@/lib/captain/integrations/xai-integration-shared";
import { runWatchlistPulseCron } from "@/lib/captain/radar/watchlist-pulse-cron";
import { INTERNAL_CRON_JOBS } from "@/lib/cron/internal-loop";

beforeEach(() => {
  state.sovereign = true;
  state.storedKey = "xai-stored-personal-key-1234567890";
  vi.stubEnv("XAI_API_KEY", "xai-server-env-key-1234567890");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("self-hosted built-in AI hard-off (card 363901312)", () => {
  it("ignores XAI_API_KEY and stored personal keys in sovereign mode", async () => {
    expect(isXaiEnvConfigured()).toBe(false);
    expect(isXaiConfigured()).toBe(false);
    expect(await resolveXaiKeySource("user-selfhost")).toBe("none");
    expect(await isXaiConfiguredForUser("user-selfhost")).toBe(false);
    expect(
      await resolveXaiKeyForScope("user-selfhost", {
        includesOtherMembers: false,
      }),
    ).toEqual({ kind: "none", reason: "no_key" });
    await expect(requireXaiApiKey("user-selfhost")).rejects.toThrow(
      noXaiKeyMessage(),
    );
    await expect(
      requireXaiApiKeyForScope("user-selfhost", {
        includesOtherMembers: false,
      }),
    ).rejects.toThrow(noXaiKeyMessage());
  });

  it("noXaiKeyMessage on self-host suggests no key/.env and points to MCP", () => {
    const msg = noXaiKeyMessage();
    expect(classifyXaiErrorMessage(msg)).toBe("no_key");
    expect(msg).not.toMatch(
      /XAI_API_KEY|.env|Upgrade|Pro|Cloud|Claude|ChatGPT/i,
    );
    expect(msg).toMatch(/MCP/i);
  });

  it("forces automatic AI insights skip in sovereign mode", async () => {
    expect(
      await skipAutomaticAiInsights({
        actorUserId: "user-selfhost",
        filterUserIds: ["user-selfhost"],
      }),
    ).toBe(true);
  });

  it("disables Radar watchlist pulse cron in sovereign mode and internal loop", async () => {
    const summary = await runWatchlistPulseCron();
    expect(summary.dueUsers).toBe(0);
    expect(summary.pulsedUsers).toBe(0);
    expect(
      INTERNAL_CRON_JOBS.some((j) => j.path.includes("watchlist/pulse-cron")),
    ).toBe(false);
  });

  it("refuses save-AI-key PATCH and test POST on self-host", async () => {
    const patchRes = await patchXaiSettings(
      new Request("http://localhost/api/settings/integrations/xai", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ apiKey: "xai-new-key-1234567890" }),
      }),
    );
    expect(patchRes.status).toBe(403);
    const patchBody = await patchRes.json();
    expect(JSON.stringify(patchBody)).not.toMatch(/Upgrade|Pro|XAI_API_KEY/i);
    expect(JSON.stringify(patchBody)).toMatch(/MCP/i);

    const testRes = await postXaiTest(
      new Request("http://localhost/api/settings/integrations/xai/test", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ apiKey: "xai-new-key-1234567890" }),
      }),
    );
    expect(testRes.status).toBe(403);
  });

  it("returns clean non-upsell 403 on built-in AI API routes on self-host", async () => {
    const calls = [
      postAiChat(
        new Request("http://localhost/api/ai/chat", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ messages: [] }),
        }),
      ),
      postAiInsights(
        new Request("http://localhost/api/ai/insights", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({}),
        }),
      ),
      getAiRecap(new Request("http://localhost/api/ai/recap")),
      postBudgetAi(
        new Request("http://localhost/api/ai/intelligence/budget", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({}),
        }),
      ),
      postStockAi(
        new Request("http://localhost/api/ai/intelligence/stock", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({}),
        }),
      ),
      postHelpAsk(
        new Request("http://localhost/api/help/ask", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ question: "test" }),
        }),
      ),
    ];
    const responses = await Promise.all(calls);
    for (const res of responses) {
      expect(res.status).toBe(403);
      const text = await res.text();
      expect(text).not.toMatch(/Upgrade|Pro|XAI_API_KEY|.env/i);
      expect(text).toMatch(/MCP/i);
    }
  });
});

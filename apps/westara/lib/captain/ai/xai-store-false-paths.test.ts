/**
 * Per-path guard: each Grok call site passes `providerOptions.xai.store=false`
 * to the AI SDK (xAI Responses API stores 30 days unless told otherwise).
 * Stock (pulse + deep) and bank CSV are covered in ai-billing-flows.test.ts,
 * receipt leftovers in budget-receipt-leftover.test.ts, the wire body in
 * xai-client.test.ts, and the full call-site list in xai-call-sites.test.ts.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/captain/ai/skip-automatic-grok", () => ({
  skipAutomaticGrok: vi.fn(async () => false),
}));
vi.mock("@/lib/captain/ai/household-ai-auto", () => ({
  skipHouseholdAutomaticAi: vi.fn(async () => false),
}));
vi.mock("ai", () => ({
  generateText: vi.fn(),
  Output: { object: (x: unknown) => x },
  APICallError: { isInstance: () => false },
}));
vi.mock("@/lib/captain/ai/ai-assistant", () => ({
  isXaiConfiguredForUser: vi.fn(async () => true),
  requireXaiApiKey: vi.fn(async () => "key"),
  resolveXaiKeySource: vi.fn(async () => "env"),
  resolveXaiKeyForScope: vi.fn(async () => ({ kind: "env", apiKey: "key" })),
  resolveXaiModelId: vi.fn(async () => "grok-4.6"),
  recordAiChatFailure: vi.fn(async () => {}),
  recordAiChatUsage: vi.fn(async () => {}),
  reserveAiTaskBudget: vi.fn(async (_u: string, task: string) => ({
    task,
    checkedCredits: 1,
    recordUsage: vi.fn(async () => {}),
    release: vi.fn(async () => {}),
  })),
  getActiveConversation: vi.fn(async () => null),
  getAiDailyUsage: vi.fn(async () => null),
  getAiMonthlyUsageStatus: vi.fn(async () => null),
  getEffectiveDeploymentXaiModelId: vi.fn(() => "grok-4.6"),
  isXaiEnvConfigured: vi.fn(() => true),
}));
vi.mock("@/lib/captain/ai/ai-task-registry", () => ({
  aiTaskMaxOutputTokens: () => 100,
  reasoningEffortForTaskModel: () => "low",
  resolveAiTaskModelId: vi.fn(async () => "grok-4.6"),
}));
vi.mock("@/lib/captain/ai/ai-usage-telemetry", () => ({
  buildAiFailureRecord: vi.fn(() => ({})),
  buildAiUsageRecord: vi.fn(() => ({})),
  logAiSoftFailUsage: vi.fn(async () => {}),
}));
vi.mock("@/lib/captain/ai/xai-client", () => ({
  createCaptainXaiProvider: () => (id: string) => id,
}));
vi.mock("@/lib/captain/pricing/yahoo-search-client", () => ({
  resolveTickerViaYahooSearch: vi.fn(async () => null),
}));
vi.mock("@/lib/captain/profile/user-settings", () => ({
  getXaiIntegrationSettings: vi.fn(async () => ({})),
}));
vi.mock("@/lib/deployment/mode", () => ({
  isSaaS: () => false,
  isSovereign: () => false,
}));
vi.mock("@/lib/entitlements/resolve", () => ({
  getEntitlementsForUser: vi.fn(async () => null),
}));
vi.mock("@/lib/ops/platform-policy", () => ({
  policyPlatformGrokEnabled: () => true,
}));
vi.mock("@/lib/ops/platform-runtime-settings", () => ({
  withPlatformPolicy: vi.fn(async (fn: (p: unknown) => unknown) => fn({})),
}));
vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { generateText } from "ai";
import { suggestAisMapLinksWithGrok } from "@/lib/captain/bank-ais/bank-ais-map-suggest-grok";
import { proposeRulesWithGrok } from "@/lib/captain/budget/budget-rules-suggest-grok";
import { testXaiConnection } from "@/lib/captain/integrations/xai-integration";
import { suggestInstrumentIsin } from "@/lib/captain/pricing/instrument-isin-suggest";

const usage = { inputTokens: 1, outputTokens: 1, totalTokens: 2 };

function lastProviderOptions(): unknown {
  const calls = vi.mocked(generateText).mock.calls;
  expect(calls.length).toBeGreaterThan(0);
  const args = calls.at(-1)?.[0] as { providerOptions?: unknown } | undefined;
  return args?.providerOptions;
}

beforeEach(() => {
  vi.mocked(generateText).mockReset();
  vi.mocked(generateText).mockResolvedValue({
    output: undefined,
    text: "Westara connection OK",
    usage,
  } as never);
});

describe("xAI store:false per call path", () => {
  it("instrument ISIN suggest", async () => {
    await suggestInstrumentIsin("u1", {
      name: "Qzxv Obscure Widget Holdings",
      currentIsin: null,
    } as never);
    expect(lastProviderOptions()).toEqual({
      xai: { store: false, reasoningEffort: "low" },
    });
  });

  it("bank AIS map suggest", async () => {
    await suggestAisMapLinksWithGrok(
      "u1",
      [{ connectionId: "r1", name: "Giro", last4: "1234" }] as never,
      [{ accountId: "a1", name: "Giro", last4: "1234" }] as never,
      "en",
    );
    expect(lastProviderOptions()).toEqual({
      xai: { store: false, reasoningEffort: "low" },
    });
  });

  it("budget rules suggest", async () => {
    await proposeRulesWithGrok(
      "u1",
      [
        {
          id: "c1",
          corePayee: "Qzxv Shop",
          suggestedNeedle: "qzxv",
          flow: "expense",
          count: 3,
          totalAmount: 30,
          dominantCategory: "Groceries",
          categoryConsistency: 1,
          alreadyCovered: false,
          distinctDateCount: 3,
          exampleTransactions: [{ payee: "Qzxv Shop", amount: 10 }],
          hostAccountIds: [],
        },
      ],
      [],
      { locale: "en" },
    );
    expect(lastProviderOptions()).toEqual({
      xai: { store: false, reasoningEffort: "low" },
    });
  });

  it("test-grok connection check", async () => {
    await testXaiConnection("u1", "xai-abcdefghijklmnopqrstuvwx");
    expect(lastProviderOptions()).toEqual({
      xai: { store: false, reasoningEffort: "low" },
    });
  });

  it("still sends store:false when the model rejects reasoningEffort", async () => {
    const { resolveXaiModelId } = await import("@/lib/captain/ai/ai-assistant");
    vi.mocked(resolveXaiModelId).mockResolvedValueOnce(
      "grok-4.20-0309-reasoning",
    );
    await testXaiConnection("u1", "xai-abcdefghijklmnopqrstuvwx");
    expect(lastProviderOptions()).toEqual({ xai: { store: false } });
  });
});

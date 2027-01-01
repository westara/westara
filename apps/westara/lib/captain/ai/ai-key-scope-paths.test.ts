/**
 * P0 (BYOK own-data only) per call path: Ask stream, Insights sheet,
 * KI Einblicke, rule suggestions, AIS map suggest. The member's own xAI key
 * must never be used when the scope includes another member's data.
 * Synthetic fixtures only (L-33): user-mara (has her own key), user-tom.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const MARA_KEY = "xai-test-byok-mara";
/** Synthetic: actors with a joint/partner-labelled account. */
const sharedAccounts = new Set<string>();
const PLATFORM_KEY = "xai-test-platform";

const reservation = {
  task: "chat",
  checkedCredits: 1,
  recordUsage: vi.fn(async () => {}),
  release: vi.fn(async () => {}),
};

vi.mock("server-only", () => ({}));
vi.mock("ai", () => ({
  generateText: vi.fn(),
  streamText: vi.fn(() => ({ stream: new ReadableStream() })),
  convertToModelMessages: vi.fn(async () => []),
  createUIMessageStreamResponse: vi.fn(
    () => new Response("ok", { status: 200 }),
  ),
  toUIMessageStream: vi.fn(() => new ReadableStream()),
  isStepCount: vi.fn(() => () => false),
  Output: { object: (value: unknown) => value },
  APICallError: { isInstance: () => false },
}));
vi.mock("@/lib/captain/ai/ai-assistant", () => ({
  requireXaiApiKeyForScope: vi.fn(),
  resolveXaiKeyForScope: vi.fn(),
  reserveAiTaskBudget: vi.fn(async () => reservation),
  getActiveConversation: vi.fn(async () => null),
  saveAiConversation: vi.fn(async () => "conv-1"),
  recordAiChatFailure: vi.fn(async () => {}),
}));
vi.mock("@/lib/captain/ai/ai-key-scope", async () => {
  const { scopeIncludesOtherMembers } = await import(
    "@/lib/captain/ai/ai-key-scope-shared"
  );
  return {
    aiScopeIncludesOtherPeople: vi.fn(
      async (input: { actorUserId: string; filterUserIds: string[] }) =>
        scopeIncludesOtherMembers(input) ||
        sharedAccounts.has(input.actorUserId),
    ),
    aiPersonFilterIncludesOtherPeople: vi.fn(
      async (_actor: string, filter: { kind: string }) => filter.kind !== "me",
    ),
  };
});
vi.mock("@/lib/captain/ai/ai-scope", () => ({
  resolveAiScope: vi.fn(
    async (
      actorUserId: string,
      _locale: string,
      filter: { kind: string; userId?: string },
    ) => ({
      actorUserId,
      locale: "en",
      filter: filter.kind === "all" ? "all" : "me",
      filterUserIds:
        filter.kind === "all"
          ? ["user-mara", "user-tom"]
          : filter.kind === "person"
            ? [filter.userId]
            : [actorUserId],
    }),
  ),
}));
vi.mock("@/lib/captain/ai/ai-task-registry", () => ({
  aiTaskMaxOutputTokens: () => 100,
  reasoningEffortForTaskModel: () => undefined,
  resolveAiTaskModelId: vi.fn(async () => "grok-4.3"),
  resolveAiTaskModel: vi.fn(async () => ({
    modelId: "grok-4.3",
    reasoningEffort: undefined,
    label: "chat",
  })),
}));
vi.mock("@/lib/captain/ai/xai-client", () => ({
  createCaptainXaiProvider: vi.fn(() => (id: string) => id),
}));
vi.mock("@/lib/captain/ai/ai-tools", () => ({
  buildAskWestaraToolset: () => ({}),
}));
vi.mock("@/lib/captain/contracts/contracts-ask", () => ({
  buildContractsAskSystemBlock: vi.fn(async () => ""),
}));
vi.mock("@/lib/captain/ai/skip-automatic-grok", () => ({
  skipAutomaticGrok: vi.fn(async () => false),
}));
vi.mock("@/lib/captain/ai/household-ai-auto", () => ({
  skipHouseholdAutomaticAi: vi.fn(async () => false),
}));
vi.mock("@/lib/captain/budget", () => ({
  getBudgetRows: vi.fn(async () => []),
}));
vi.mock("@/lib/captain/budget/budget-transactions", () => ({
  getBudgetTransactions: vi.fn(async () => []),
}));
vi.mock("@/lib/captain/budget/budget-rules", () => ({
  getBudgetRulesAnalytics: vi.fn(async () => null),
}));
vi.mock("@/lib/captain/profile", () => ({
  getCaptainProfile: vi.fn(async () => ({ baseCurrency: "EUR" })),
}));
vi.mock("@/lib/captain/accounts", () => ({
  getAccountsSettings: vi.fn(async () => []),
}));
vi.mock("@/lib/captain/bridge", () => ({
  getBridgeBarStats: vi.fn(async () => ({ hasData: false })),
  getBridgePageData: vi.fn(async () => null),
}));
vi.mock("@/lib/captain/fleet", () => ({
  getFleetRows: vi.fn(async () => [
    {
      symbol: "QZXV",
      marketValue: 1000,
      momentum: { score: 50 },
      unrealizedPct: 1,
    },
  ]),
}));
vi.mock("@/lib/captain/profile/user-settings", () => ({
  getXaiIntegrationSettings: vi.fn(async () => ({ useHeavyForTrading: false })),
}));
vi.mock("@/lib/captain/pricing/price-service", () => ({
  applyCachedPricesToUserHoldings: vi.fn(async () => {}),
}));
vi.mock("@/lib/captain/radar/radar-preview-access", () => ({
  canAccessRadarPreviewServer: vi.fn(async () => false),
}));
vi.mock("@/lib/captain/ai/ai-insights-cache", () => ({
  getCachedAiInsights: vi.fn(async () => null),
  clearCachedAiInsights: vi.fn(async () => {}),
  setCachedAiInsights: vi.fn(async () => {}),
}));
vi.mock("@/lib/captain/ai/ai-insights-context", () => ({
  buildAiInsightsContext: vi.fn(async () => ({ context: "" })),
  buildAiInsightsSystemPrompt: vi.fn(() => ""),
}));
vi.mock("@/lib/deployment/mode", () => ({
  isSaaS: () => false,
  isSovereign: () => false,
}));
vi.mock("@/lib/entitlements/enforce", () => ({
  assertPrimaryHouseholdFeature: vi.fn(async () => {}),
}));
vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { generateText, streamText } from "ai";
import { DomainError } from "@/lib/api/domain-error-shared";
import {
  getActiveConversation,
  requireXaiApiKeyForScope,
  reserveAiTaskBudget,
  resolveXaiKeyForScope,
  saveAiConversation,
} from "@/lib/captain/ai/ai-assistant";
import { startAiChatStream } from "@/lib/captain/ai/ai-chat-stream";
import { classifyAiClientError } from "@/lib/captain/ai/ai-client-error-shared";
import { generateCaptainAiInsights } from "@/lib/captain/ai/ai-insights";
import { generateBudgetIntelligence } from "@/lib/captain/ai/ai-intelligence-budget";
import { generateStockIntelligence } from "@/lib/captain/ai/ai-intelligence-stock";
import { aiPersonFilterIncludesOtherPeople } from "@/lib/captain/ai/ai-key-scope";
import {
  AI_BYOK_HOUSEHOLD_SCOPE,
  AI_BYOK_HOUSEHOLD_SCOPE_MESSAGE,
} from "@/lib/captain/ai/ai-key-scope-shared";
import { createCaptainXaiProvider } from "@/lib/captain/ai/xai-client";
import { suggestAisMapLinksWithGrok } from "@/lib/captain/bank-ais/bank-ais-map-suggest-grok";
import { proposeRulesWithGrok } from "@/lib/captain/budget/budget-rules-suggest-grok";
import { getFleetRows } from "@/lib/captain/fleet";

const usage = { inputTokens: 1, outputTokens: 1, totalTokens: 2 };

const byokHouseholdError = () =>
  new DomainError(AI_BYOK_HOUSEHOLD_SCOPE, {
    httpStatus: 409,
    message: AI_BYOK_HOUSEHOLD_SCOPE_MESSAGE,
  });

const chatInput = (person?: string) => ({
  userId: "user-mara",
  messages: [
    {
      id: "m1",
      role: "user" as const,
      parts: [
        { type: "text" as const, text: "How did we spend in September?" },
      ],
    },
  ],
  reuseContext: false,
  locale: "en" as const,
  person,
});

const cluster = {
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
} as never;

beforeEach(() => {
  vi.mocked(generateText).mockReset();
  vi.mocked(streamText).mockClear();
  vi.mocked(reserveAiTaskBudget).mockClear();
  vi.mocked(requireXaiApiKeyForScope).mockReset();
  vi.mocked(resolveXaiKeyForScope).mockReset();
  vi.mocked(getActiveConversation).mockReset();
  vi.mocked(getActiveConversation).mockResolvedValue(null);
  vi.mocked(saveAiConversation).mockClear();
  vi.mocked(createCaptainXaiProvider).mockClear();
  vi.mocked(aiPersonFilterIncludesOtherPeople).mockClear();
  reservation.release.mockClear();
  sharedAccounts.clear();
  vi.mocked(getFleetRows).mockClear();
});

describe("Ask stream", () => {
  it("household view + only Mara's own key → 409, no reservation, no model call", async () => {
    vi.mocked(requireXaiApiKeyForScope).mockRejectedValue(byokHouseholdError());
    const outcome = await startAiChatStream(chatInput("all"));
    expect(outcome.ok).toBe(false);
    expect(outcome.response.status).toBe(409);
    const body = (await outcome.response.json()) as {
      code: string;
      error: string;
    };
    expect(body.code).toBe(AI_BYOK_HOUSEHOLD_SCOPE);
    expect(classifyAiClientError(JSON.stringify(body))).toBe(
      "byok_household_scope",
    );
    expect(requireXaiApiKeyForScope).toHaveBeenCalledWith("user-mara", {
      includesOtherMembers: true,
    });
    expect(reserveAiTaskBudget).not.toHaveBeenCalled();
    expect(streamText).not.toHaveBeenCalled();
  });

  it("Tom's chip counts as other member's data", async () => {
    vi.mocked(requireXaiApiKeyForScope).mockRejectedValue(byokHouseholdError());
    await startAiChatStream(chatInput("11111111-1111-4111-8111-111111111111"));
    expect(requireXaiApiKeyForScope).toHaveBeenCalledWith("user-mara", {
      includesOtherMembers: true,
    });
  });

  it("Me view: own key allowed, conversation saved without the marker", async () => {
    vi.mocked(requireXaiApiKeyForScope).mockResolvedValue({
      apiKey: MARA_KEY,
      source: "user",
    });
    const outcome = await startAiChatStream(chatInput("me"));
    expect(outcome.ok).toBe(true);
    expect(requireXaiApiKeyForScope).toHaveBeenCalledWith("user-mara", {
      includesOtherMembers: false,
    });
    expect(createCaptainXaiProvider).toHaveBeenCalledWith(MARA_KEY);
    const opts = vi.mocked(streamText).mock.calls[0]?.[0] as unknown as {
      onFinish: (e: { text: string; usage: unknown }) => Promise<void>;
    };
    await opts.onFinish({ text: "Answer", usage });
    const saved = vi.mocked(saveAiConversation).mock.calls[0]?.[1] ?? [];
    expect(saved.length).toBeGreaterThan(0);
    // Explicit false on every message (a missing marker would fail closed).
    expect(saved.every((m) => m.householdScope === false)).toBe(true);
  });

  it("household view on the platform key marks the conversation", async () => {
    vi.mocked(requireXaiApiKeyForScope).mockResolvedValue({
      apiKey: PLATFORM_KEY,
      source: "env",
    });
    await startAiChatStream(chatInput("all"));
    expect(createCaptainXaiProvider).toHaveBeenCalledWith(PLATFORM_KEY);
    const opts = vi.mocked(streamText).mock.calls[0]?.[0] as unknown as {
      onFinish: (e: { text: string; usage: unknown }) => Promise<void>;
    };
    await opts.onFinish({ text: "Answer", usage });
    const saved = vi.mocked(saveAiConversation).mock.calls[0]?.[1] ?? [];
    expect(saved.length).toBeGreaterThan(0);
    expect(saved.every((m) => m.householdScope === true)).toBe(true);
  });

  it("switching back to Me keeps the own key away from a marked thread", async () => {
    vi.mocked(getActiveConversation).mockResolvedValue({
      id: "conv-1",
      title: "t",
      updatedAt: new Date(0).toISOString(),
      contextCache: null,
      messages: [
        {
          role: "assistant",
          content: "Tom spent 120 EUR on Qzxv Shop.",
          createdAt: new Date(0).toISOString(),
          householdScope: true,
        },
      ],
    });
    vi.mocked(requireXaiApiKeyForScope).mockRejectedValue(byokHouseholdError());
    const outcome = await startAiChatStream(chatInput("me"));
    expect(outcome.response.status).toBe(409);
    expect(requireXaiApiKeyForScope).toHaveBeenCalledWith("user-mara", {
      includesOtherMembers: true,
    });
    expect(streamText).not.toHaveBeenCalled();
  });
});

describe("Ask stream – threads from before P0 (Legal R-a, S2-2)", () => {
  it("unmarked thread + actor shares a household → household scope", async () => {
    vi.mocked(getActiveConversation).mockResolvedValue({
      id: "conv-legacy",
      title: "t",
      updatedAt: new Date(0).toISOString(),
      contextCache: null,
      messages: [
        {
          role: "user",
          content: "What did we spend?",
          createdAt: new Date(0).toISOString(),
        },
      ],
    });
    vi.mocked(requireXaiApiKeyForScope).mockRejectedValue(byokHouseholdError());
    const outcome = await startAiChatStream(chatInput("me"));
    expect(outcome.response.status).toBe(409);
    expect(requireXaiApiKeyForScope).toHaveBeenCalledWith("user-mara", {
      includesOtherMembers: true,
    });
    expect(aiPersonFilterIncludesOtherPeople).toHaveBeenCalledWith(
      "user-mara",
      { kind: "all" },
    );
    expect(reserveAiTaskBudget).not.toHaveBeenCalled();
  });

  it("unmarked thread + Solo without joint/partner accounts → own key, no 409", async () => {
    vi.mocked(getActiveConversation).mockResolvedValue({
      id: "conv-legacy-solo",
      title: "t",
      updatedAt: new Date(0).toISOString(),
      contextCache: null,
      messages: [
        {
          role: "assistant",
          content: "You spent 40 EUR at Qzxv Shop.",
          createdAt: new Date(0).toISOString(),
        },
      ],
    });
    vi.mocked(aiPersonFilterIncludesOtherPeople).mockResolvedValueOnce(false);
    vi.mocked(requireXaiApiKeyForScope).mockResolvedValue({
      apiKey: MARA_KEY,
      source: "user",
    });
    const outcome = await startAiChatStream(chatInput("me"));
    expect(outcome.ok).toBe(true);
    expect(requireXaiApiKeyForScope).toHaveBeenCalledWith("user-mara", {
      includesOtherMembers: false,
    });
    expect(createCaptainXaiProvider).toHaveBeenCalledWith(MARA_KEY);
  });

  it("unmarked thread + Solo with a joint/partner account → household scope", async () => {
    vi.mocked(getActiveConversation).mockResolvedValue({
      id: "conv-legacy-joint",
      title: "t",
      updatedAt: new Date(0).toISOString(),
      contextCache: null,
      messages: [
        {
          role: "user",
          content: "What did I spend?",
          createdAt: new Date(0).toISOString(),
        },
      ],
    });
    // The real helper returns true for a joint/partner-labelled account.
    vi.mocked(aiPersonFilterIncludesOtherPeople).mockResolvedValueOnce(true);
    vi.mocked(requireXaiApiKeyForScope).mockRejectedValue(byokHouseholdError());
    const outcome = await startAiChatStream(chatInput("me"));
    expect(outcome.response.status).toBe(409);
    expect(requireXaiApiKeyForScope).toHaveBeenCalledWith("user-mara", {
      includesOtherMembers: true,
    });
  });

  it("an own-scope thread (explicit false) stays own scope", async () => {
    vi.mocked(getActiveConversation).mockResolvedValue({
      id: "conv-own",
      title: "t",
      updatedAt: new Date(0).toISOString(),
      contextCache: null,
      messages: [
        {
          role: "user",
          content: "What did I spend?",
          createdAt: new Date(0).toISOString(),
          householdScope: false,
        },
      ],
    });
    vi.mocked(requireXaiApiKeyForScope).mockResolvedValue({
      apiKey: MARA_KEY,
      source: "user",
    });
    await startAiChatStream(chatInput("me"));
    expect(requireXaiApiKeyForScope).toHaveBeenCalledWith("user-mara", {
      includesOtherMembers: false,
    });
  });
});

describe("Ask stream – no stored thread but resent history (S2-1)", () => {
  const withPriorAssistantTurn = () => {
    const input = chatInput("me");
    return {
      ...input,
      messages: [
        {
          id: "m0",
          role: "user" as const,
          parts: [{ type: "text" as const, text: "What did we spend?" }],
        },
        {
          id: "a0",
          role: "assistant" as const,
          parts: [
            { type: "text" as const, text: "Tom spent 120 EUR at Qzxv Shop." },
          ],
        },
        ...input.messages,
      ],
    };
  };

  it("prior assistant turns without a stored thread → household scope", async () => {
    vi.mocked(requireXaiApiKeyForScope).mockRejectedValue(byokHouseholdError());
    const outcome = await startAiChatStream(withPriorAssistantTurn() as never);
    expect(outcome.response.status).toBe(409);
    expect(requireXaiApiKeyForScope).toHaveBeenCalledWith("user-mara", {
      includesOtherMembers: true,
    });
    expect(streamText).not.toHaveBeenCalled();
  });

  it("first turn of a new session (no assistant turns) stays own scope", async () => {
    vi.mocked(requireXaiApiKeyForScope).mockResolvedValue({
      apiKey: MARA_KEY,
      source: "user",
    });
    await startAiChatStream(chatInput("me"));
    expect(requireXaiApiKeyForScope).toHaveBeenCalledWith("user-mara", {
      includesOtherMembers: false,
    });
    expect(aiPersonFilterIncludesOtherPeople).not.toHaveBeenCalled();
  });
});

describe("Stock intelligence (Legal R-b)", () => {
  const stockRequest = {
    symbols: ["QZXV"],
    mode: "pulse",
    includePortfolioContext: true,
  } as never;

  it("own key + joint/partner account: portfolio block dropped, own key used", async () => {
    sharedAccounts.add("user-mara");
    vi.mocked(resolveXaiKeyForScope).mockImplementation(
      async (_u: string, opts: { includesOtherMembers: boolean }) =>
        opts.includesOtherMembers
          ? { kind: "none", reason: "byok_household_scope" }
          : { kind: "user", apiKey: MARA_KEY },
    );
    vi.mocked(generateText).mockRejectedValue(new Error("synthetic stop"));
    await generateStockIntelligence("user-mara", stockRequest, "en").catch(
      () => null,
    );
    expect(resolveXaiKeyForScope).toHaveBeenNthCalledWith(1, "user-mara", {
      includesOtherMembers: true,
    });
    expect(getFleetRows).not.toHaveBeenCalled();
    expect(createCaptainXaiProvider).toHaveBeenCalledWith(MARA_KEY);
    const prompts = vi
      .mocked(generateText)
      .mock.calls.map((c) => JSON.stringify(c[0]));
    expect(prompts.every((p) => !p.includes("weight="))).toBe(true);
  });

  it("platform key available: portfolio block kept, own key not used", async () => {
    sharedAccounts.add("user-mara");
    vi.mocked(resolveXaiKeyForScope).mockResolvedValue({
      kind: "env",
      apiKey: PLATFORM_KEY,
    });
    vi.mocked(generateText).mockRejectedValue(new Error("synthetic stop"));
    await generateStockIntelligence("user-mara", stockRequest, "en").catch(
      () => null,
    );
    expect(getFleetRows).toHaveBeenCalledWith("user-mara");
    expect(createCaptainXaiProvider).toHaveBeenCalledWith(PLATFORM_KEY);
    expect(createCaptainXaiProvider).not.toHaveBeenCalledWith(MARA_KEY);
  });

  it("no joint/partner account: own key with portfolio block", async () => {
    vi.mocked(resolveXaiKeyForScope).mockResolvedValue({
      kind: "user",
      apiKey: MARA_KEY,
    });
    vi.mocked(generateText).mockRejectedValue(new Error("synthetic stop"));
    await generateStockIntelligence("user-mara", stockRequest, "en").catch(
      () => null,
    );
    expect(resolveXaiKeyForScope).toHaveBeenCalledWith("user-mara", {
      includesOtherMembers: false,
    });
    expect(getFleetRows).toHaveBeenCalledWith("user-mara");
  });
});

describe("Insights sheet", () => {
  it("household data + only own key → local fallback, no charge, no model call", async () => {
    vi.mocked(resolveXaiKeyForScope).mockResolvedValue({
      kind: "none",
      reason: "byok_household_scope",
    });
    const result = await generateCaptainAiInsights(
      "user-mara",
      { scope: "budget", year: 2026, month: 9 } as never,
      "en",
    );
    expect(aiPersonFilterIncludesOtherPeople).toHaveBeenCalledWith(
      "user-mara",
      { kind: "all" },
    );
    expect(resolveXaiKeyForScope).toHaveBeenCalledWith("user-mara", {
      includesOtherMembers: true,
    });
    expect(result.source).toBe("local");
    expect(reserveAiTaskBudget).not.toHaveBeenCalled();
    expect(generateText).not.toHaveBeenCalled();
  });
});

describe("KI Einblicke", () => {
  it("household data + only own key → local result, no charge, no model call", async () => {
    vi.mocked(resolveXaiKeyForScope).mockResolvedValue({
      kind: "none",
      reason: "byok_household_scope",
    });
    const result = await generateBudgetIntelligence(
      "user-mara",
      { year: 2026, month: 9 } as never,
      "en",
    );
    expect(resolveXaiKeyForScope).toHaveBeenCalledWith("user-mara", {
      includesOtherMembers: true,
    });
    expect(result.source).toBe("local");
    expect(reserveAiTaskBudget).not.toHaveBeenCalled();
    expect(generateText).not.toHaveBeenCalled();
  });

  it("platform key is used for household data when the plan includes Grok", async () => {
    vi.mocked(resolveXaiKeyForScope).mockResolvedValue({
      kind: "env",
      apiKey: PLATFORM_KEY,
    });
    vi.mocked(generateText).mockRejectedValue(new Error("synthetic stop"));
    await generateBudgetIntelligence(
      "user-mara",
      { year: 2026, month: 9 } as never,
      "en",
    ).catch(() => null);
    expect(createCaptainXaiProvider).toHaveBeenCalledWith(PLATFORM_KEY);
    expect(createCaptainXaiProvider).not.toHaveBeenCalledWith(MARA_KEY);
  });
});

describe("rule suggestions", () => {
  it("defaults to household scope (fail closed) and skips without a key", async () => {
    vi.mocked(resolveXaiKeyForScope).mockResolvedValue({
      kind: "none",
      reason: "byok_household_scope",
    });
    const result = await proposeRulesWithGrok("user-mara", [cluster], [], {
      locale: "en",
    });
    expect(result).toBeNull();
    expect(resolveXaiKeyForScope).toHaveBeenCalledWith("user-mara", {
      includesOtherMembers: true,
    });
    expect(reserveAiTaskBudget).not.toHaveBeenCalled();
    expect(generateText).not.toHaveBeenCalled();
  });

  it("own scope passes through and uses the chosen key", async () => {
    vi.mocked(resolveXaiKeyForScope).mockResolvedValue({
      kind: "user",
      apiKey: MARA_KEY,
    });
    vi.mocked(generateText).mockResolvedValue({
      output: undefined,
      usage,
    } as never);
    await proposeRulesWithGrok("user-mara", [cluster], [], {
      locale: "en",
      includesOtherMembers: false,
    });
    expect(resolveXaiKeyForScope).toHaveBeenCalledWith("user-mara", {
      includesOtherMembers: false,
    });
    expect(createCaptainXaiProvider).toHaveBeenCalledWith(MARA_KEY);
  });
});

describe("AIS map suggest", () => {
  const remotes = [
    {
      id: "11111111-1111-4111-8111-111111111111",
      product: "Giro",
      kind: "cash",
      last4: "1234",
      holder: null,
    },
  ] as never;
  const candidates = [
    {
      id: "22222222-2222-4222-8222-222222222222",
      name: "Cash",
      type: "cash",
      last4: "1234",
      owner: null,
    },
  ] as never;

  it("defaults to household scope (fail closed) and skips without a key", async () => {
    vi.mocked(resolveXaiKeyForScope).mockResolvedValue({
      kind: "none",
      reason: "byok_household_scope",
    });
    const result = await suggestAisMapLinksWithGrok(
      "user-mara",
      remotes,
      candidates,
      "de",
    );
    expect(result).toBeNull();
    expect(resolveXaiKeyForScope).toHaveBeenCalledWith("user-mara", {
      includesOtherMembers: true,
    });
    expect(generateText).not.toHaveBeenCalled();
  });

  it("platform key for another member's accounts", async () => {
    vi.mocked(resolveXaiKeyForScope).mockResolvedValue({
      kind: "env",
      apiKey: PLATFORM_KEY,
    });
    vi.mocked(generateText).mockResolvedValue({
      output: { suggestions: [] },
      usage,
    } as never);
    await suggestAisMapLinksWithGrok("user-mara", remotes, candidates, "de", {
      includesOtherMembers: true,
    });
    expect(createCaptainXaiProvider).toHaveBeenCalledWith(PLATFORM_KEY);
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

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
}));
vi.mock("@/lib/captain/ai/skip-automatic-grok", async () => {
  const { skipHouseholdAutomaticAi } = await import(
    "@/lib/captain/ai/household-ai-auto"
  );
  return {
    skipAutomaticGrok: vi.fn(
      async (input: { actorUserId: string }) =>
        await skipHouseholdAutomaticAi(input.actorUserId),
    ),
  };
});
vi.mock("@/lib/captain/radar/radar-preview-access", () => ({
  canAccessRadarPreviewServer: vi.fn(async () => true),
}));
vi.mock("@/lib/captain/ai/household-ai-auto", () => ({
  skipHouseholdAutomaticAi: vi.fn(async () => true),
}));
vi.mock("@/lib/captain/ai/ai-assistant", () => ({
  isXaiConfiguredForUser: vi.fn(async () => true),
  requireXaiApiKey: vi.fn(async () => "key"),
  resolveXaiKeySource: vi.fn(async () => "env"),
  resolveXaiKeyForScope: vi.fn(async () => ({ kind: "env", apiKey: "key" })),
  requireXaiApiKeyForScope: vi.fn(async () => ({
    apiKey: "key",
    source: "env",
  })),
  reserveAiTaskBudget: vi.fn(async () => ({
    recordUsage: vi.fn(),
    release: vi.fn(),
  })),
  getActiveConversation: vi.fn(async () => null),
  saveAiConversation: vi.fn(async () => {}),
  recordAiChatFailure: vi.fn(async () => {}),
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
  createCaptainXaiProvider: () => (id: string) => id,
}));
vi.mock("@/lib/captain/ai/ai-scope", () => ({
  resolveAiScope: vi.fn(async () => ({
    actorUserId: "u1",
    locale: "en",
    filter: "me",
    filterUserIds: ["u1"],
  })),
}));
vi.mock("@/lib/captain/ai/ai-key-scope", () => ({
  aiScopeIncludesOtherPeople: vi.fn(async () => false),
  aiPersonFilterIncludesOtherPeople: vi.fn(async () => false),
}));
vi.mock("@/lib/captain/ai/ai-tools", () => ({
  buildAskWestaraToolset: () => ({}),
}));
vi.mock("@/lib/captain/contracts/contracts-ask", () => ({
  buildContractsAskSystemBlock: vi.fn(async () => ""),
}));
vi.mock("@/lib/captain/integrations/xai-integration-shared", () => ({
  buildXaiProviderOptions: () => undefined,
}));
vi.mock("@/lib/captain/budget/budget-rules", () => ({
  applyBudgetRulesToBankCsvRows: vi.fn(
    async (_userId: string, rows: unknown[]) => rows.map(() => null),
  ),
  getBudgetRules: vi.fn(async () => []),
}));
vi.mock("@/lib/captain/budget/budget-custom-categories", () => ({
  getBudgetCustomCategoriesForActor: vi.fn(async () => []),
}));
vi.mock("@/lib/captain/budget/budget-internal-transfer", () => ({
  loadTransferMatchAccountsForActor: vi.fn(async () => []),
}));
vi.mock("@/lib/captain/profile/user-settings", () => ({
  getUserLocale: vi.fn(async () => "en"),
}));
vi.mock("@/lib/db/cron-queries", () => ({
  listWatchlistPulseCandidates: vi.fn(async () => []),
}));
vi.mock("@/lib/captain/radar/watchlist-pulse-cron-shared", () => ({
  planWatchlistPulseCronBatches: () => [{ userId: "u1", symbols: ["AAPL"] }],
}));
vi.mock("@/lib/captain/ai/ai-intelligence-stock", () => ({
  generateStockIntelligence: vi.fn(),
}));
vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { generateText, streamText } from "ai";
import { startAiChatStream } from "@/lib/captain/ai/ai-chat-stream";
import { generateStockIntelligence } from "@/lib/captain/ai/ai-intelligence-stock";
import {
  analyzeBankCsv,
  categorizeBankStatement,
} from "@/lib/captain/ai/bank-csv-analyze";
import { skipHouseholdAutomaticAi } from "@/lib/captain/ai/household-ai-auto";
import { suggestAisMapLinksWithGrok } from "@/lib/captain/bank-ais/bank-ais-map-suggest-grok";
import { categorizeAmazonReceiptTitles } from "@/lib/captain/budget/budget-receipt-leftover";
import { proposeRulesWithGrok } from "@/lib/captain/budget/budget-rules-suggest-grok";
import { runWatchlistPulseCron } from "@/lib/captain/radar/watchlist-pulse-cron";

const tx = {
  id: "t1",
  date: "2026-09-01",
  description: "Qzxv Unmatched POS",
  amount: 12.5,
  currency: "EUR",
  flow: "expense" as const,
};

beforeEach(() => {
  vi.mocked(generateText).mockReset();
  vi.mocked(streamText).mockClear();
  vi.mocked(generateStockIntelligence).mockReset();
  vi.mocked(skipHouseholdAutomaticAi).mockClear();
  vi.mocked(skipHouseholdAutomaticAi).mockResolvedValue(true);
});

describe("automatic AI paths when the household flag is on", () => {
  it("does not call xAI while categorising new bank lines", async () => {
    const outcome = await categorizeBankStatement(
      "u1",
      {
        year: 2026,
        month: 9,
        format: "generic",
        transactions: [tx],
        listedAccounts: [],
      },
      "en",
    );
    expect(generateText).not.toHaveBeenCalled();
    expect(outcome.result.source).toBe("local");
    expect(outcome.skipReason).toBeUndefined();
  });

  it("does not call xAI for CSV auto-categorise", async () => {
    const outcome = await analyzeBankCsv(
      "u1",
      {
        year: 2026,
        month: 9,
        format: "generic",
        transactions: [tx],
        listedAccounts: [],
      },
      "en",
    );
    expect(generateText).not.toHaveBeenCalled();
    expect(outcome.result.source).toBe("local");
  });

  it("does not call xAI for rule suggestions", async () => {
    const result = await proposeRulesWithGrok(
      "u1",
      [{ alreadyCovered: false } as never],
      [],
    );
    expect(result).toBeNull();
    expect(generateText).not.toHaveBeenCalled();
  });

  it("does not call xAI for the daily watchlist summary", async () => {
    const summary = await runWatchlistPulseCron();
    expect(generateStockIntelligence).not.toHaveBeenCalled();
    expect(summary.skippedAiAutoDisabled).toBe(1);
    expect(summary.failed).toBe(0);
  });

  it("does not call xAI for leftover bank-account matching", async () => {
    const result = await suggestAisMapLinksWithGrok(
      "u1",
      [
        {
          id: "11111111-1111-4111-8111-111111111111",
          product: "Giro",
          kind: "cash",
          last4: "1234",
          holder: null,
        },
      ],
      [
        {
          id: "22222222-2222-4222-8222-222222222222",
          name: "Cash",
          type: "cash",
          last4: "1234",
          owner: null,
        },
      ],
      "de",
    );
    expect(result).toBeNull();
    expect(generateText).not.toHaveBeenCalled();
  });

  it("does not call xAI for Amazon receipt leftover titles", async () => {
    const result = await categorizeAmazonReceiptTitles(
      "u1",
      [
        {
          sourceHash: "h1",
          title: "Qzxv obscure widget",
          totalOwed: 9.99,
          department: null,
        } as never,
      ],
      "all" as never,
    );
    expect(generateText).not.toHaveBeenCalled();
    expect(result.get("h1")).toBe("Other");
  });
});

describe("Ask Westara when the household flag is on", () => {
  it("still calls xAI", async () => {
    const outcome = await startAiChatStream({
      userId: "u1",
      messages: [
        {
          id: "m1",
          role: "user",
          parts: [{ type: "text", text: "What cash do I have?" }],
        },
      ],
      reuseContext: false,
      locale: "en",
    });
    expect(outcome.ok).toBe(true);
    expect(streamText).toHaveBeenCalledTimes(1);
    expect(skipHouseholdAutomaticAi).not.toHaveBeenCalled();
  });
});

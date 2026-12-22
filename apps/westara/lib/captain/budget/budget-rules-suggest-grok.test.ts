import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("ai", () => ({
  generateText: vi.fn(),
  Output: { object: (x: unknown) => x },
}));
vi.mock("@/lib/captain/ai/ai-assistant", () => ({
  reserveAiTaskBudget: vi.fn(async () => ({
    task: "budget_rules_suggest",
    checkedCredits: 1,
    recordUsage: vi.fn(async () => {}),
    release: vi.fn(async () => {}),
  })),
  resolveXaiKeyForScope: vi.fn(async () => ({
    kind: "env",
    apiKey: "key",
  })),
}));
vi.mock("@/lib/captain/ai/ai-task-registry", () => ({
  aiTaskMaxOutputTokens: () => 100,
  reasoningEffortForTaskModel: () => undefined,
  resolveAiTaskModelId: vi.fn(async () => "grok-4.3"),
}));
vi.mock("@/lib/captain/ai/xai-client", () => ({
  createCaptainXaiProvider: () => (id: string) => id,
}));
vi.mock("@/lib/captain/ai/household-ai-auto", () => ({
  skipHouseholdAutomaticAi: vi.fn(async () => false),
}));
vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { generateText } from "ai";
import type { BudgetRuleSuggestCluster } from "@/lib/captain/budget/budget-rules-suggest-engine-shared";
import { proposeRulesWithGrok } from "@/lib/captain/budget/budget-rules-suggest-grok";

function cluster(
  overrides: Partial<BudgetRuleSuggestCluster> = {},
): BudgetRuleSuggestCluster {
  return {
    id: "c-tk",
    corePayee: "TK Maxx Berlin",
    suggestedNeedle: "tk maxx",
    flow: "expense",
    count: 4,
    totalAmount: 120,
    dominantCategory: "Shopping",
    categoryConsistency: 1,
    alreadyCovered: false,
    distinctDateCount: 4,
    exampleTransactions: [{ payee: "TK Maxx Berlin", amount: 30 }],
    hostAccountIds: [],
    ...overrides,
  };
}

beforeEach(() => {
  vi.mocked(generateText).mockReset();
});

describe("proposeRulesWithGrok Art. 9 outbound", () => {
  it("skips Grok when every uncovered cluster hits the matcher", async () => {
    const art9 = cluster({
      id: "c-health",
      dominantCategory: "Health & Medical",
      corePayee: "REWE",
      suggestedNeedle: "rewe",
    });
    const result = await proposeRulesWithGrok("u1", [art9], [], {
      includesOtherMembers: false,
    });
    expect(result).toBeNull();
    expect(generateText).not.toHaveBeenCalled();
  });

  it("still calls Grok for non–Art. 9 clusters", async () => {
    vi.mocked(generateText).mockResolvedValue({
      output: { suggestions: [] },
      usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
    } as never);
    await proposeRulesWithGrok("u1", [cluster()], [], {
      includesOtherMembers: false,
    });
    expect(generateText).toHaveBeenCalledTimes(1);
    const prompt = String(
      vi.mocked(generateText).mock.calls[0]?.[0]?.prompt ?? "",
    );
    expect(prompt).toMatch(/TK Maxx/i);
  });
});

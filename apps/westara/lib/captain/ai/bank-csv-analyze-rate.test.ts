import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("ai", () => {
  class LoadAPIKeyError extends Error {
    static isInstance(error: unknown): boolean {
      return error instanceof LoadAPIKeyError;
    }
  }
  class APICallError extends Error {
    static isInstance(error: unknown): boolean {
      return error instanceof APICallError;
    }
  }
  return {
    generateText: vi.fn(),
    Output: { object: (value: unknown) => value },
    LoadAPIKeyError,
    APICallError,
  };
});
vi.mock("@/lib/rate-limit", () => ({
  consumeUserRateLimit: vi.fn(async () => undefined),
}));
vi.mock("@/lib/captain/ai/household-ai-auto", () => ({
  skipHouseholdAutomaticAi: vi.fn(async () => false),
}));
vi.mock("@/lib/captain/ai/ai-assistant", () => ({
  resolveXaiKeyForScope: vi.fn(async () => ({ kind: "env", apiKey: "key" })),
  reserveAiTaskBudget: vi.fn(async () => ({
    recordUsage: vi.fn(),
    release: vi.fn(async () => undefined),
  })),
  recordAiChatFailure: vi.fn(async () => undefined),
}));
vi.mock("@/lib/captain/ai/ai-task-registry", () => ({
  aiTaskMaxOutputTokens: () => 100,
  reasoningEffortForTaskModel: () => undefined,
  resolveAiTaskModelId: vi.fn(async () => "grok-test"),
}));
vi.mock("@/lib/captain/ai/xai-client", () => ({
  createCaptainXaiProvider: () => (id: string) => id,
}));
vi.mock("@/lib/captain/ai/ai-key-scope", () => ({
  aiBankAccountIncludesOtherPeople: vi.fn(async () => false),
  aiPersonFilterIncludesOtherPeople: vi.fn(async () => false),
}));
vi.mock("@/lib/captain/budget/budget-rules", () => ({
  applyBudgetRulesToBankCsvRows: vi.fn(async () => []),
}));
vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { generateText } from "ai";
import {
  reserveAiTaskBudget,
  resolveXaiKeyForScope,
} from "@/lib/captain/ai/ai-assistant";
import { categorizeBankStatement } from "@/lib/captain/ai/bank-csv-analyze";
import { skipHouseholdAutomaticAi } from "@/lib/captain/ai/household-ai-auto";
import { consumeUserRateLimit } from "@/lib/rate-limit";

const unmatched = {
  id: "t1",
  date: "2023-08-18",
  description: "Qzxv Unmatched POS",
  amount: 4.38,
  currency: "EUR",
  flow: "expense" as const,
};

const request = {
  year: 2023,
  month: 8,
  format: "camt052" as const,
  transactions: [unmatched],
  listedAccounts: [],
  merchantCategoryLocks: [],
};

beforeEach(() => {
  vi.mocked(consumeUserRateLimit).mockClear();
  vi.mocked(generateText).mockReset();
  vi.mocked(skipHouseholdAutomaticAi).mockReset();
  vi.mocked(skipHouseholdAutomaticAi).mockResolvedValue(false);
  vi.mocked(resolveXaiKeyForScope).mockResolvedValue({
    kind: "env",
    apiKey: "key",
  } as never);
});

describe("analyze_csv meter", () => {
  it("does not consume the limit when no model call will run", async () => {
    vi.mocked(skipHouseholdAutomaticAi).mockResolvedValue(true);
    const outcome = await categorizeBankStatement("user-1", request, "en", {
      meterAnalyzeCsv: true,
      grokLeftovers: true,
    });
    expect(outcome.result.rows).toHaveLength(1);
    expect(consumeUserRateLimit).not.toHaveBeenCalled();
    expect(generateText).not.toHaveBeenCalled();
  });

  it("consumes analyze_csv once when a model call will run", async () => {
    vi.mocked(generateText).mockResolvedValue({
      output: {
        headline: "SYNTH",
        summaryMarkdown: "SYNTH",
        rows: [
          {
            id: "t1",
            category: "Groceries",
            confidence: 0.5,
          },
        ],
      },
      usage: { inputTokens: 1, outputTokens: 1 },
    } as never);
    await categorizeBankStatement("user-1", request, "en", {
      meterAnalyzeCsv: true,
      grokLeftovers: true,
    });
    expect(consumeUserRateLimit).toHaveBeenCalledTimes(1);
    expect(consumeUserRateLimit).toHaveBeenCalledWith("user-1", "analyze_csv");
    expect(generateText).toHaveBeenCalled();
  });

  it("does not consume analyze_csv when the budget reservation throws", async () => {
    vi.mocked(reserveAiTaskBudget).mockRejectedValueOnce(
      new Error("budget exhausted"),
    );
    const outcome = await categorizeBankStatement("user-1", request, "en", {
      meterAnalyzeCsv: true,
      grokLeftovers: true,
    });
    expect(outcome.result.rows).toHaveLength(1);
    expect(consumeUserRateLimit).not.toHaveBeenCalled();
    expect(generateText).not.toHaveBeenCalled();
  });

  it("releases the reservation when the limit throws", async () => {
    const release = vi.fn(async () => undefined);
    vi.mocked(reserveAiTaskBudget).mockResolvedValueOnce({
      recordUsage: vi.fn(),
      release,
    } as never);
    vi.mocked(consumeUserRateLimit).mockRejectedValueOnce(
      Object.assign(new Error("limit"), { code: "RATE_LIMITED" }),
    );
    await expect(
      categorizeBankStatement("user-1", request, "en", {
        meterAnalyzeCsv: true,
        grokLeftovers: true,
      }),
    ).rejects.toThrow("limit");
    expect(release).toHaveBeenCalledTimes(1);
  });

  it("does not call the model when the limit throws", async () => {
    vi.mocked(consumeUserRateLimit).mockRejectedValueOnce(
      Object.assign(new Error("limit"), { code: "RATE_LIMITED" }),
    );
    await expect(
      categorizeBankStatement("user-1", request, "en", {
        meterAnalyzeCsv: true,
        grokLeftovers: true,
      }),
    ).rejects.toThrow("limit");
    expect(generateText).not.toHaveBeenCalled();
  });
});

/**
 * Multi-call flows bill ONE charge per user action: the checked task weight
 * once, extra per-symbol / per-chunk rows carry 0 billed credits.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const recorded: Record<string, unknown>[] = [];
const checked: string[] = [];
const released: string[] = [];

vi.mock("ai", () => ({
  generateText: vi.fn(),
  Output: { object: (x: unknown) => x },
}));

vi.mock("@/lib/captain/ai/ai-assistant", async () => {
  const { buildAiChatAuditMetadata } = await import(
    "@/lib/captain/ai/ai-billing-shared"
  );
  const { aiTaskCheckedCredits } = await import(
    "@/lib/captain/ai/ai-billing-shared"
  );
  return {
    reserveAiTaskBudget: vi.fn(async (_u: string, task: string) => {
      checked.push(task);
      let settled = false;
      return {
        task,
        checkedCredits: aiTaskCheckedCredits(task as never),
        recordUsage: async (meta: Record<string, unknown>) => {
          recorded.push(
            buildAiChatAuditMetadata({
              ...meta,
              billed: !settled,
            } as never),
          );
          settled = true;
        },
        release: async () => {
          if (!settled) released.push(task);
          settled = true;
        },
      };
    }),
    isXaiConfiguredForUser: vi.fn(async () => true),
    requireXaiApiKey: vi.fn(async () => "key"),
    resolveXaiKeySource: vi.fn(async () => "env"),
    resolveXaiKeyForScope: vi.fn(async () => ({ kind: "env", apiKey: "key" })),
    recordAiChatFailure: vi.fn(async () => {}),
    recordAiChatUsage: vi.fn(async (_u: string, meta: never) => {
      recorded.push(buildAiChatAuditMetadata(meta));
    }),
  };
});

vi.mock("@/lib/captain/ai/ai-task-registry", () => ({
  aiTaskMaxOutputTokens: () => 100,
  reasoningEffortForTaskModel: () => undefined,
  resolveAiTaskModelId: vi.fn(async () => "grok-4-heavy"),
}));
vi.mock("@/lib/captain/ai/xai-client", () => ({
  createCaptainXaiProvider: () => (id: string) => id,
}));
vi.mock("@/lib/captain/fleet", () => ({ getFleetRows: vi.fn(async () => []) }));
vi.mock("@/lib/captain/pricing/price-service", () => ({
  applyCachedPricesToUserHoldings: vi.fn(async () => {}),
}));
vi.mock("@/lib/captain/profile/user-settings", () => ({
  getXaiIntegrationSettings: vi.fn(async () => ({ useHeavyForTrading: true })),
}));
vi.mock("@/lib/captain/budget/budget-internal-transfer", () => ({
  loadTransferMatchAccountsForActor: vi.fn(async () => []),
}));
vi.mock("@/lib/captain/budget/budget-rules", () => ({
  applyBudgetRulesToBankCsvRows: vi.fn(async (_u: string, rows: unknown[]) =>
    rows.map(() => null),
  ),
}));
vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/lib/captain/ai/ai-key-scope", () => ({
  aiScopeIncludesOtherPeople: vi.fn(async () => false),
}));
vi.mock("@/lib/captain/ai/skip-automatic-grok", () => ({
  skipAutomaticGrok: vi.fn(async () => false),
}));
vi.mock("@/lib/captain/ai/household-ai-auto", () => ({
  skipHouseholdAutomaticAi: vi.fn(async () => false),
}));

import { generateText } from "ai";
import { generateStockIntelligence } from "@/lib/captain/ai/ai-intelligence-stock";
import { sumAuditCredits } from "@/lib/captain/ai/ai-monthly-credits-shared";
import { BANK_CSV_GROK_CHUNK_SIZE } from "@/lib/captain/ai/ai-task-registry-shared";
import { categorizeBankStatement } from "@/lib/captain/ai/bank-csv-analyze";

const usage = { inputTokens: 10, outputTokens: 10, totalTokens: 20 };

const deepOutput = {
  verdict: "hold",
  confidencePct: 50,
  headline: "h",
  summaryMarkdown: "s",
  keyReasons: [],
  risks: [],
  riskRewardRatio: 1,
  suggestedPositionPct: 1,
  sentimentScore: 0,
  crowdPsychology: "c",
  momentumSummary: "m",
  macroOverlay: "o",
  simulateTradeType: "none",
};

const billedSum = () =>
  sumAuditCredits(recorded.map((metadata) => ({ metadata })));

beforeEach(() => {
  recorded.length = 0;
  checked.length = 0;
  released.length = 0;
  vi.mocked(generateText).mockReset();
});

describe("reservation refunds", () => {
  it("stock: every symbol hard-fails → the reservation is released, nothing billed", async () => {
    vi.mocked(generateText).mockRejectedValue(new Error("xai 503"));
    await expect(
      generateStockIntelligence(
        "u1",
        { symbols: ["AAPL", "MSFT"], mode: "deep" } as never,
        "en",
      ),
    ).rejects.toThrow();
    expect(recorded).toHaveLength(0);
    expect(released).toEqual(["stock_intelligence"]);
  });

  it("stock: success is not refunded", async () => {
    vi.mocked(generateText).mockResolvedValue({
      output: deepOutput,
      usage,
    } as never);
    await generateStockIntelligence(
      "u1",
      { symbols: ["AAPL"], mode: "deep" } as never,
      "en",
    );
    expect(released).toEqual([]);
    expect(billedSum()).toBe(5);
  });
});

describe("stock intelligence", () => {
  it("3 symbols: checks 5 once, charges 5 once", async () => {
    vi.mocked(generateText).mockResolvedValue({
      output: deepOutput,
      usage,
    } as never);
    const results = await generateStockIntelligence(
      "u1",
      { symbols: ["AAPL", "MSFT", "NVDA"], mode: "deep" } as never,
      "en",
    );
    expect(results).toHaveLength(3);
    expect(checked).toEqual(["stock_intelligence"]);
    expect(recorded.map((r) => r.billedCredits)).toEqual([5, 0, 0]);
    expect(billedSum()).toBe(5);
  });

  it("soft-fail on the first symbol bills once, later successes bill 0", async () => {
    vi.mocked(generateText)
      .mockResolvedValueOnce({ output: undefined, usage } as never)
      .mockResolvedValue({ output: deepOutput, usage } as never);
    await generateStockIntelligence(
      "u1",
      { symbols: ["AAPL", "MSFT", "NVDA"], mode: "deep" } as never,
      "en",
    );
    expect(recorded.map((r) => r.billedCredits)).toEqual([5, 0, 0]);
    expect(billedSum()).toBe(5);
  });

  it("watchlist pulse with 3 symbols charges 1 once", async () => {
    vi.mocked(generateText).mockResolvedValue({
      output: {
        stance: "watch",
        confidencePct: 50,
        oneLiner: "o",
        momentumNote: "m",
        psychologyNote: "p",
        invalidation: "i",
      },
      usage,
    } as never);
    await generateStockIntelligence(
      "u1",
      { symbols: ["AAPL", "MSFT", "NVDA"], mode: "pulse" } as never,
      "en",
    );
    expect(checked).toEqual(["stock_pulse"]);
    expect(billedSum()).toBe(1);
  });
});

describe("bank CSV", () => {
  const transactions = Array.from(
    { length: BANK_CSV_GROK_CHUNK_SIZE * 3 },
    (_, i) => ({
      id: `tx-${i}`,
      date: "2026-09-01",
      description: `Qzxv Unmatched Payee ${i}`,
      amount: 12.34 + i,
      currency: "EUR",
      flow: "expense" as const,
    }),
  );

  it("does not call or charge Grok when leftover proposals are off", async () => {
    vi.mocked(generateText).mockImplementation((async () => ({
      output: {
        headline: "h",
        summaryMarkdown: "s",
        rows: [{ id: "tx-0", category: "Groceries", flags: [] }],
      },
      usage,
    })) as never);
    const outcome = await categorizeBankStatement(
      "u1",
      {
        year: 2026,
        month: 9,
        format: "generic",
        transactions,
        listedAccounts: [],
      } as never,
      "en",
    );
    expect(outcome.result.rows.every((row) => row.category === "Other")).toBe(
      true,
    );
    expect(vi.mocked(generateText)).not.toHaveBeenCalled();
    expect(checked).toEqual([]);
    expect(billedSum()).toBe(0);
  });

  it("charges one CSV leftover pass and does not book the category", async () => {
    vi.mocked(generateText).mockImplementation((async () => ({
      output: {
        headline: "h",
        summaryMarkdown: "s",
        rows: [{ id: "tx-0", category: "Groceries", flags: [] }],
      },
      usage,
    })) as never);
    const outcome = await categorizeBankStatement(
      "u1",
      {
        year: 2026,
        month: 9,
        format: "generic",
        transactions,
        listedAccounts: [],
      } as never,
      "en",
      { grokLeftovers: true, includesOtherMembers: false },
    );
    expect(outcome.result.rows.every((row) => row.category === "Other")).toBe(
      true,
    );
    expect(outcome.result.rows[0]?.suggestedCategory).toBe("Groceries");
    expect(outcome.result.rows[0]?.applied).not.toBe(true);
    expect(vi.mocked(generateText)).toHaveBeenCalledTimes(3);
    expect(checked).toEqual(["bank_csv"]);
    expect(billedSum()).toBe(3);
  });
});

describe("xAI store:false", () => {
  const storeFlags = () =>
    vi
      .mocked(generateText)
      .mock.calls.map(
        (c) =>
          (c[0] as { providerOptions?: { xai?: { store?: unknown } } })
            .providerOptions?.xai?.store,
      );

  it("stock deep sends store:false on every symbol call", async () => {
    vi.mocked(generateText).mockResolvedValue({
      output: deepOutput,
      usage,
    } as never);
    await generateStockIntelligence(
      "u1",
      { symbols: ["AAPL", "MSFT"], mode: "deep" } as never,
      "en",
    );
    expect(storeFlags()).toEqual([false, false]);
  });

  it("stock pulse sends store:false on every symbol call", async () => {
    vi.mocked(generateText).mockResolvedValue({
      output: {
        stance: "watch",
        confidencePct: 50,
        oneLiner: "o",
        momentumNote: "m",
        psychologyNote: "p",
        invalidation: "i",
      },
      usage,
    } as never);
    await generateStockIntelligence(
      "u1",
      { symbols: ["AAPL", "MSFT"], mode: "pulse" } as never,
      "en",
    );
    expect(storeFlags()).toEqual([false, false]);
  });

  it("CSV leftover pass sends store:false and does not book the category", async () => {
    const transactions = Array.from(
      { length: BANK_CSV_GROK_CHUNK_SIZE * 2 },
      (_, i) => ({
        id: `tx-${i}`,
        date: "2026-09-01",
        description: `Qzxv Unmatched Payee ${i}`,
        amount: 12.34 + i,
        currency: "EUR",
        flow: "expense" as const,
      }),
    );
    vi.mocked(generateText).mockImplementation((async () => ({
      output: {
        headline: "h",
        summaryMarkdown: "s",
        rows: [{ id: "tx-0", category: "Groceries", flags: [] }],
      },
      usage,
    })) as never);
    const outcome = await categorizeBankStatement(
      "u1",
      {
        year: 2026,
        month: 9,
        format: "generic",
        transactions,
        listedAccounts: [],
      } as never,
      "en",
      { grokLeftovers: true, includesOtherMembers: false },
    );
    expect(outcome.result.rows.every((row) => row.category === "Other")).toBe(
      true,
    );
    expect(storeFlags()).toEqual([false, false]);
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const bufferedStreamWrites: unknown[] = [];

vi.mock("ai", () => ({
  generateText: vi.fn(),
  streamText: vi.fn(() => ({ stream: new ReadableStream() })),
  convertToModelMessages: vi.fn(async () => []),
  createUIMessageStream: vi.fn(({ execute, onEnd }) => {
    bufferedStreamWrites.length = 0;
    execute({
      writer: {
        write: (part: unknown) => {
          bufferedStreamWrites.push(part);
        },
      },
    });
    void Promise.resolve(onEnd?.()).catch(() => {});
    return {};
  }),
  createUIMessageStreamResponse: vi.fn(
    () => new Response("ok", { status: 200 }),
  ),
  toUIMessageStream: vi.fn(() => new ReadableStream()),
  generateId: vi.fn(() => "msg-id"),
  isStepCount: vi.fn(() => () => false),
}));
vi.mock("@/lib/captain/ai/ai-assistant", () => ({
  requireXaiApiKeyForScope: vi.fn(async () => ({
    apiKey: "key",
    source: "env",
  })),
  reserveAiTaskBudget: vi.fn(async () => ({
    recordUsage: vi.fn(async () => {}),
    release: vi.fn(async () => {}),
  })),
  getActiveConversation: vi.fn(async () => null),
  saveAiConversation: vi.fn(async () => {}),
  recordAiChatFailure: vi.fn(async () => {}),
}));
vi.mock("@/lib/captain/ai/ai-task-registry", () => ({
  aiTaskMaxOutputTokens: () => 100,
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
  runMonthWealthAsk: vi.fn(async () => null),
}));
vi.mock("@/lib/captain/contracts/contracts-ask", () => ({
  buildContractsAskSystemBlock: vi.fn(async () => ""),
}));
vi.mock("@/lib/captain/integrations/xai-integration-shared", () => ({
  buildXaiProviderOptions: () => undefined,
}));
vi.mock("@/lib/captain/ai/ai-key-scope-shared", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("@/lib/captain/ai/ai-key-scope-shared")
    >();
  return {
    ...actual,
    threadHistoryRequiresHouseholdScope: vi.fn(async () => false),
  };
});

import { generateText, isStepCount, streamText } from "ai";
import { AI_ASK_MAX_TOOL_STEPS } from "@/lib/captain/ai/ai-ask-system-shared";
import {
  type AiTaskReservation,
  reserveAiTaskBudget,
  saveAiConversation,
} from "@/lib/captain/ai/ai-assistant";
import { startAiChatStream } from "@/lib/captain/ai/ai-chat-stream";
import { runMonthWealthAsk } from "@/lib/captain/ai/ai-tools";

const savingsExplain = {
  topic: "savings-rate" as const,
  rate: 18,
  income: 9000,
  consumption: 7380,
  windowDays: 90,
};

const longAnswer =
  "**18 %** — Savings rate from your books with enough words to pass quality.";

describe("buffered Explain first turn", () => {
  beforeEach(() => {
    vi.mocked(generateText).mockReset();
    vi.mocked(streamText).mockReset();
    vi.mocked(saveAiConversation).mockClear();
    vi.mocked(streamText).mockImplementation(
      () =>
        ({
          stream: new ReadableStream(),
        }) as never,
    );
    vi.mocked(generateText).mockResolvedValue({
      text: longAnswer,
      usage: { inputTokens: 1, outputTokens: 2, totalTokens: 3 },
    } as never);
    vi.mocked(reserveAiTaskBudget).mockResolvedValue({
      task: "chat",
      checkedCredits: 1,
      recordUsage: vi.fn(async () => {}),
      release: vi.fn(async () => {}),
    } satisfies AiTaskReservation);
  });

  it("uses generateText with abortSignal on first Explain turn", async () => {
    const abort = new AbortController();
    await startAiChatStream({
      userId: "u1",
      messages: [
        {
          id: "m1",
          role: "user",
          parts: [{ type: "text", text: "Explain" }],
        },
      ],
      explainContext: savingsExplain,
      reuseContext: false,
      locale: "en",
      abortSignal: abort.signal,
    });
    expect(generateText).toHaveBeenCalled();
    const firstCall = vi.mocked(generateText).mock.calls[0]?.[0];
    expect(firstCall?.abortSignal).toBeDefined();
  });

  it("marks buffered explain stream chunks with aiGenerated metadata", async () => {
    await startAiChatStream({
      userId: "u1",
      messages: [
        {
          id: "m1",
          role: "user",
          parts: [{ type: "text", text: "Explain" }],
        },
      ],
      explainContext: savingsExplain,
      reuseContext: false,
      locale: "en",
    });
    expect(bufferedStreamWrites).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: "start",
          messageMetadata: { aiGenerated: true },
        }),
      ]),
    );
  });

  it("settles usage once and returns interrupted copy on abort", async () => {
    const recordUsage = vi.fn(async () => {});
    vi.mocked(reserveAiTaskBudget).mockResolvedValue({
      task: "chat",
      checkedCredits: 1,
      recordUsage,
      release: vi.fn(async () => {}),
    } satisfies AiTaskReservation);
    vi.mocked(generateText).mockRejectedValue(
      Object.assign(new Error("aborted"), { name: "AbortError" }),
    );
    await startAiChatStream({
      userId: "u1",
      messages: [
        {
          id: "m1",
          role: "user",
          parts: [{ type: "text", text: "Explain" }],
        },
      ],
      explainContext: savingsExplain,
      reuseContext: false,
      locale: "en",
      abortSignal: new AbortController().signal,
    });
    expect(recordUsage).toHaveBeenCalledTimes(1);
    expect(streamText).not.toHaveBeenCalled();
    expect(saveAiConversation).not.toHaveBeenCalled();
  });

  it("drops explain context from the system prompt on later user turns", async () => {
    await startAiChatStream({
      userId: "u1",
      messages: [
        {
          id: "m1",
          role: "user",
          parts: [{ type: "text", text: "first" }],
        },
        {
          id: "m2",
          role: "user",
          parts: [{ type: "text", text: "second" }],
        },
      ],
      explainContext: savingsExplain,
      reuseContext: false,
      locale: "en",
    });
    expect(generateText).not.toHaveBeenCalled();
    expect(streamText).toHaveBeenCalled();
    const system = vi.mocked(streamText).mock.calls[0]?.[0]?.system as string;
    expect(system).not.toMatch(/Explain KPI context/);
    expect(isStepCount).toHaveBeenCalledWith(AI_ASK_MAX_TOOL_STEPS);
    const prepareStep = vi.mocked(streamText).mock.calls[0]?.[0]?.prepareStep;
    expect(prepareStep).toBeTypeOf("function");
    expect(
      prepareStep?.({
        stepNumber: AI_ASK_MAX_TOOL_STEPS - 1,
      } as never),
    ).toEqual({ toolChoice: "none" });
    expect(prepareStep?.({ stepNumber: 0 } as never)).toBeUndefined();
  });
});

describe("net-worth fast path", () => {
  const wealth = {
    topic: "month-wealth-change" as const,
    monthDelta: 1200,
    investmentPnl: 800,
    income: 500,
    expense: 100,
    residual: 0,
    residualKind: "none" as const,
    investmentDrivers: ["VWCE"],
    netWorth: 100000,
    year: 2026,
    month: 10,
    baseCurrency: "EUR",
  };

  beforeEach(() => {
    bufferedStreamWrites.length = 0;
    vi.mocked(streamText).mockClear();
    vi.mocked(generateText).mockClear();
    vi.mocked(runMonthWealthAsk).mockReset();
    vi.mocked(runMonthWealthAsk).mockResolvedValue(null);
    vi.mocked(reserveAiTaskBudget).mockResolvedValue({
      task: "chat",
      checkedCredits: 1,
      recordUsage: vi.fn(async () => {}),
      release: vi.fn(async () => {}),
    } satisfies AiTaskReservation);
  });

  it("answers the starter from the books and does not call the model", async () => {
    const recordUsage = vi.fn(async () => {});
    const release = vi.fn(async () => {});
    vi.mocked(reserveAiTaskBudget).mockResolvedValue({
      task: "chat",
      checkedCredits: 1,
      recordUsage,
      release,
    } satisfies AiTaskReservation);
    vi.mocked(runMonthWealthAsk).mockResolvedValue(wealth);
    await startAiChatStream({
      userId: "u1",
      messages: [
        {
          id: "m1",
          role: "user",
          parts: [
            {
              type: "text",
              text: "What moved net worth in the last 30 days?",
            },
          ],
        },
      ],
      reuseContext: false,
      locale: "en",
    });
    expect(streamText).not.toHaveBeenCalled();
    expect(generateText).not.toHaveBeenCalled();
    expect(runMonthWealthAsk).toHaveBeenCalled();
    await vi.waitFor(() => expect(recordUsage).toHaveBeenCalled());
    const deltas = bufferedStreamWrites.filter(
      (part) =>
        typeof part === "object" &&
        part !== null &&
        (part as { type?: string }).type === "text-delta",
    );
    expect(JSON.stringify(deltas)).toMatch(/1[,.]?200|1200/);
    expect(recordUsage).toHaveBeenCalled();
    expect(release).not.toHaveBeenCalled();
  });

  it("refunds the credit when the books have no wealth figure", async () => {
    const recordUsage = vi.fn(async () => {});
    const release = vi.fn(async () => {});
    vi.mocked(reserveAiTaskBudget).mockResolvedValue({
      task: "chat",
      checkedCredits: 1,
      recordUsage,
      release,
    } satisfies AiTaskReservation);
    vi.mocked(runMonthWealthAsk).mockResolvedValue(null);
    await startAiChatStream({
      userId: "u1",
      messages: [
        {
          id: "m1",
          role: "user",
          parts: [
            {
              type: "text",
              text: "What moved net worth in the last 30 days?",
            },
          ],
        },
      ],
      reuseContext: false,
      locale: "en",
    });
    expect(streamText).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(release).toHaveBeenCalled());
    expect(recordUsage).not.toHaveBeenCalled();
    expect(JSON.stringify(bufferedStreamWrites)).toContain(
      "I can't see that in your books yet.",
    );
  });
});

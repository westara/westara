import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const generateText = vi.fn();
const resolveXaiKeySource = vi.fn();
const requireXaiApiKey = vi.fn();
const resolveXaiModelId = vi.fn();
const consumeUserRateLimit = vi.fn();
const recordAiChatUsage = vi.fn();
const recordAiChatFailure = vi.fn();

vi.mock("ai", () => ({
  generateText: (...args: unknown[]) => generateText(...args),
}));

vi.mock("@/lib/captain/ai/ai-assistant", () => ({
  resolveXaiKeySource: (...args: unknown[]) => resolveXaiKeySource(...args),
  requireXaiApiKey: (...args: unknown[]) => requireXaiApiKey(...args),
  resolveXaiModelId: (...args: unknown[]) => resolveXaiModelId(...args),
  recordAiChatUsage: (...args: unknown[]) => recordAiChatUsage(...args),
  recordAiChatFailure: (...args: unknown[]) => recordAiChatFailure(...args),
}));

vi.mock("@/lib/captain/ai/xai-client", () => ({
  createCaptainXaiProvider: () => (modelId: string) => modelId,
}));

vi.mock("@/lib/deployment/mode", () => ({
  getDeploymentMode: () => "saas",
}));

vi.mock("@/lib/rate-limit", () => ({
  consumeUserRateLimit: (...args: unknown[]) => consumeUserRateLimit(...args),
}));

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { askHelpGuide } from "@/lib/captain/help/help-guide-ask";

describe("askHelpGuide", () => {
  beforeEach(() => {
    generateText.mockReset();
    resolveXaiKeySource.mockReset();
    requireXaiApiKey.mockReset();
    resolveXaiModelId.mockReset();
    consumeUserRateLimit.mockReset();
    recordAiChatUsage.mockReset();
    recordAiChatFailure.mockReset();
    resolveXaiKeySource.mockResolvedValue("env");
    requireXaiApiKey.mockResolvedValue("test-key");
    resolveXaiModelId.mockResolvedValue("grok-4.3");
    consumeUserRateLimit.mockResolvedValue(undefined);
    recordAiChatUsage.mockResolvedValue(undefined);
    recordAiChatFailure.mockResolvedValue(undefined);
    generateText.mockResolvedValue({
      text: "ANSWER\nChoose **Renew access** on Accounts.",
      usage: { inputTokens: 12, outputTokens: 8, totalTokens: 20 },
    });
  });

  it("does not call the model when no guide matches", async () => {
    const result = await askHelpGuide({
      userId: "user-1",
      locale: "en",
      question: "xqzq yyywww plonk",
    });
    expect(result).toEqual({ status: "no_match" });
    expect(generateText).not.toHaveBeenCalled();
    expect(resolveXaiKeySource).not.toHaveBeenCalled();
    expect(recordAiChatUsage).not.toHaveBeenCalled();
  });

  it("sends only the question and matched guides", async () => {
    const result = await askHelpGuide({
      userId: "user-1",
      locale: "en",
      question: "renew expired bank access DE89370400440532013000",
    });
    expect(result.status).toBe("answer");
    expect(generateText).toHaveBeenCalledTimes(1);
    const call = generateText.mock.calls[0]?.[0] as {
      system: string;
      prompt: string;
      providerOptions: { xai: { store: false } };
    };
    expect(call.prompt).toContain("Renew access");
    expect(call.prompt).not.toContain("DE89");
    expect(call.prompt).not.toContain("query_holdings");
    expect(call.system).toContain("no access to books");
    expect(call.providerOptions).toEqual({ xai: { store: false } });
    expect(consumeUserRateLimit).toHaveBeenCalledWith(
      "user-1",
      "help_guide_ask",
    );
    expect(recordAiChatUsage).toHaveBeenCalledTimes(1);
    const usage = recordAiChatUsage.mock.calls[0]?.[1] as {
      task: string;
      keySource: string;
      billed: boolean;
      promptTokens: number;
    };
    expect(usage.task).toBe("help_guide_ask");
    expect(usage.keySource).toBe("env");
    expect(usage.billed).toBe(false);
    expect(usage.promptTokens).toBe(12);
  });

  it("returns the guides without a model call when AI is not connected", async () => {
    resolveXaiKeySource.mockResolvedValue("none");
    const result = await askHelpGuide({
      userId: "user-1",
      locale: "en",
      question: "renew expired bank access",
    });
    expect(result.status).toBe("articles");
    expect(generateText).not.toHaveBeenCalled();
    if (result.status !== "articles") return;
    expect(
      result.sources.some((source) => source.id === "ais-troubleshoot"),
    ).toBe(true);
  });
});

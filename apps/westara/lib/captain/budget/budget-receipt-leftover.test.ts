import { beforeEach, describe, expect, it, vi } from "vitest";

const recordUsage = vi.fn(async () => {});
const release = vi.fn(async () => {});

vi.mock("server-only", () => ({}));
vi.mock("ai", () => ({
  generateText: vi.fn(),
  Output: { object: (x: unknown) => x },
}));
vi.mock("@/lib/captain/ai/ai-assistant", () => ({
  isXaiConfiguredForUser: vi.fn(async () => true),
  requireXaiApiKey: vi.fn(async () => "key"),
  resolveXaiKeySource: vi.fn(async () => "env"),
  resolveXaiKeyForScope: vi.fn(async () => ({ kind: "env", apiKey: "key" })),
  reserveAiTaskBudget: vi.fn(async () => ({
    task: "bank_csv",
    checkedCredits: 3,
    recordUsage,
    release,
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
vi.mock("@/lib/captain/budget/budget-rules", () => ({
  getBudgetRules: vi.fn(async () => []),
}));
vi.mock("@/lib/captain/budget/budget-custom-categories", () => ({
  getBudgetCustomCategoriesForActor: vi.fn(async () => []),
}));
vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/lib/captain/ai/skip-automatic-grok", () => ({
  skipAutomaticGrok: vi.fn(async () => false),
}));
vi.mock("@/lib/captain/ai/household-ai-auto", () => ({
  skipHouseholdAutomaticAi: vi.fn(async () => false),
}));

import { generateText } from "ai";
import {
  reserveAiTaskBudget,
  resolveXaiKeyForScope,
} from "@/lib/captain/ai/ai-assistant";
import type { AmazonReceiptItem } from "@/lib/captain/budget/budget-receipt-amazon-shared";
import { categorizeAmazonReceiptTitles } from "@/lib/captain/budget/budget-receipt-leftover";

const item = {
  sourceHash: "h1",
  title: "Qzxv obscure widget",
  totalOwed: 9.99,
  department: null,
} as unknown as AmazonReceiptItem;

const usage = { inputTokens: 1, outputTokens: 1, totalTokens: 2 };

beforeEach(() => {
  recordUsage.mockClear();
  release.mockClear();
  vi.mocked(generateText).mockReset();
  vi.mocked(reserveAiTaskBudget).mockClear();
  vi.mocked(resolveXaiKeyForScope).mockClear();
});

describe("categorizeAmazonReceiptTitles leftover Grok billing", () => {
  it("reserves before the call and settles on success", async () => {
    vi.mocked(generateText).mockResolvedValue({
      output: { rows: [{ id: "L1", category: "Groceries" }] },
      usage,
    } as never);
    await categorizeAmazonReceiptTitles("u1", [item], "all" as never);
    expect(reserveAiTaskBudget).toHaveBeenCalledWith("u1", "bank_csv");
    expect(recordUsage).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it("sends providerOptions.xai.store=false", async () => {
    vi.mocked(generateText).mockResolvedValue({
      output: { rows: [{ id: "L1", category: "Groceries" }] },
      usage,
    } as never);
    await categorizeAmazonReceiptTitles("u1", [item], "all" as never);
    expect(vi.mocked(generateText).mock.calls[0]?.[0]).toMatchObject({
      providerOptions: { xai: { store: false } },
    });
  });

  it("releases the reservation when the model call fails", async () => {
    vi.mocked(generateText).mockRejectedValue(new Error("xai 503"));
    const result = await categorizeAmazonReceiptTitles(
      "u1",
      [item],
      "all" as never,
    );
    expect(recordUsage).not.toHaveBeenCalled();
    expect(release).toHaveBeenCalledTimes(1);
    expect(result.get("h1")).toBeDefined();
  });

  it("skips Grok when the budget refuses the reservation", async () => {
    vi.mocked(reserveAiTaskBudget).mockRejectedValueOnce(new Error("limit"));
    await categorizeAmazonReceiptTitles("u1", [item], "all" as never);
    expect(generateText).not.toHaveBeenCalled();
  });

  // P0 BYOK own-data only. Synthetic users (L-33): user-mara (BYOK), user-tom.
  it("flags another member's chip so the own key is not used", async () => {
    vi.mocked(resolveXaiKeyForScope).mockResolvedValueOnce({
      kind: "none",
      reason: "byok_household_scope",
    });
    const out = await categorizeAmazonReceiptTitles("user-mara", [item], {
      kind: "person",
      userId: "user-tom",
    });
    expect(resolveXaiKeyForScope).toHaveBeenCalledWith("user-mara", {
      includesOtherMembers: true,
    });
    expect(reserveAiTaskBudget).not.toHaveBeenCalled();
    expect(generateText).not.toHaveBeenCalled();
    expect(out.get("h1")).toBeDefined();
  });

  it("never sends Art. 9 payee titles in the Grok prompt", async () => {
    vi.mocked(generateText).mockResolvedValue({
      output: { rows: [] },
      usage,
    } as never);
    const sensitive = {
      ...item,
      sourceHash: "h-art9",
      title: "Arztpraxis Dr. Example",
    };
    await categorizeAmazonReceiptTitles(
      "u1",
      [sensitive, item],
      "all" as never,
    );
    const prompt = String(
      vi.mocked(generateText).mock.calls[0]?.[0]?.prompt ?? "",
    );
    expect(prompt).not.toMatch(/Arztpraxis/i);
    expect(prompt).toContain("Qzxv obscure widget");
  });

  it("treats the actor's own chip as own data", async () => {
    vi.mocked(generateText).mockResolvedValue({
      output: { rows: [] },
      usage,
    } as never);
    await categorizeAmazonReceiptTitles("user-mara", [item], { kind: "me" });
    expect(resolveXaiKeyForScope).toHaveBeenCalledWith("user-mara", {
      includesOtherMembers: false,
    });
  });
});

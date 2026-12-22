/**
 * P0 (BYOK own-data only) for bank categorisation (S1-1): the member's own
 * xAI key is used only for own data. Other member's bookings or a
 * joint/partner host account → platform key, or local categorisation.
 * Synthetic fixtures only (L-33): fake ids, fake key strings, fake payees.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/captain/ai/household-ai-auto", () => ({
  skipHouseholdAutomaticAi: vi.fn(async () => false),
}));
vi.mock("ai", () => ({
  generateText: vi.fn(),
  Output: { object: (x: unknown) => x },
}));
vi.mock("@/lib/captain/ai/ai-assistant", () => ({
  reserveAiTaskBudget: vi.fn(async (_u: string, task: string) => ({
    task,
    checkedCredits: 3,
    recordUsage: vi.fn(async () => {}),
    release: vi.fn(async () => {}),
  })),
  resolveXaiKeyForScope: vi.fn(),
  recordAiChatFailure: vi.fn(async () => {}),
}));
vi.mock("@/lib/captain/ai/ai-task-registry", () => ({
  aiTaskMaxOutputTokens: () => 100,
  reasoningEffortForTaskModel: () => undefined,
  resolveAiTaskModelId: vi.fn(async () => "grok-4.3"),
}));
vi.mock("@/lib/captain/ai/xai-client", () => ({
  createCaptainXaiProvider: vi.fn(() => (id: string) => id),
}));
vi.mock("@/lib/captain/budget/budget-internal-transfer", () => ({
  loadTransferMatchAccountsForActor: vi.fn(async () => []),
}));
vi.mock("@/lib/captain/budget/budget-rules", () => ({
  applyBudgetRulesToBankCsvRows: vi.fn(async (_u: string, rows: unknown[]) =>
    rows.map(() => null),
  ),
}));
vi.mock("@/lib/captain/ai/ai-key-scope", () => ({
  aiBankAccountIncludesOtherPeople: vi.fn(async () => true),
  aiPersonFilterIncludesOtherPeople: vi.fn(async () => true),
}));
vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { generateText } from "ai";
import {
  reserveAiTaskBudget,
  resolveXaiKeyForScope,
} from "@/lib/captain/ai/ai-assistant";
import { chooseXaiKeyForScope } from "@/lib/captain/ai/ai-key-scope-shared";
import { categorizeBankStatement } from "@/lib/captain/ai/bank-csv-analyze";
import { createCaptainXaiProvider } from "@/lib/captain/ai/xai-client";

const MARA_KEY = "xai-test-byok-mara";
const PLATFORM_KEY = "xai-test-platform";

const request = {
  year: 2026,
  month: 9,
  format: "generic",
  transactions: [
    {
      id: "r0",
      date: "2026-09-03",
      description: "Qzxv Unmatched POS",
      amount: 23.5,
      currency: "EUR",
      flow: "expense" as const,
    },
  ],
  listedAccounts: [],
} as never;

/** Mara stores her own key; platform key on/off per test. */
function keys(platform: boolean) {
  vi.mocked(resolveXaiKeyForScope).mockImplementation(
    async (_userId: string, opts: { includesOtherMembers: boolean }) =>
      chooseXaiKeyForScope({
        byokKey: MARA_KEY,
        platformAllowed: platform,
        platformKey: platform ? PLATFORM_KEY : null,
        includesOtherMembers: opts.includesOtherMembers,
      }),
  );
}

beforeEach(() => {
  vi.mocked(generateText).mockReset();
  vi.mocked(generateText).mockResolvedValue({
    output: { headline: "h", summaryMarkdown: "s", rows: [] },
    usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
  } as never);
  vi.mocked(resolveXaiKeyForScope).mockReset();
  vi.mocked(createCaptainXaiProvider).mockClear();
  vi.mocked(reserveAiTaskBudget).mockClear();
});

describe("categorizeBankStatement key scope", () => {
  it("leaves an unknown line uncategorized and does not call the model", async () => {
    keys(true);
    const outcome = await categorizeBankStatement("user-mara", request, "en", {
      includesOtherMembers: false,
    });
    expect(outcome.result.rows[0]?.category).toBe("Other");
    expect(outcome.result.source).toBe("local");
    expect(generateText).not.toHaveBeenCalled();
    expect(resolveXaiKeyForScope).not.toHaveBeenCalled();
    expect(reserveAiTaskBudget).not.toHaveBeenCalled();
    expect(createCaptainXaiProvider).not.toHaveBeenCalled();
  });
});

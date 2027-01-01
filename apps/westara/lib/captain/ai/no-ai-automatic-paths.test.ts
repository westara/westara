import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * "No AI stops automatic Grok": every automatic xAI path honours the personal
 * opt-out (actor or any member in view) and the household switch. The gate is
 * emulated with the real pure rule so the scope each path passes is tested.
 */
const state = vi.hoisted(() => ({
  householdOff: false,
  flags: {} as Record<string, boolean>,
  /** Members the ledger scope returns for the "all" view. */
  members: ["u1", "u2"] as string[],
  otherMembers: false,
}));

vi.mock("server-only", () => ({}));
vi.mock("ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("ai")>()),
  generateText: vi.fn(),
  Output: { object: (value: unknown) => value },
}));
vi.mock("@/lib/captain/merchants/merchant-category-lock", () => ({
  loadMerchantCategoryLocks: vi.fn(async () => []),
}));
vi.mock("@/lib/captain/ai/household-ai-auto", () => ({
  skipHouseholdAutomaticAi: vi.fn(async () => state.householdOff),
}));
vi.mock("@/lib/captain/ai/ai-auto-insights-gate", async () => {
  const shared = await import("@/lib/captain/ai/ai-auto-insights-gate-shared");
  return {
    skipAutomaticAiInsights: vi.fn(
      async (scope: { actorUserId: string; filterUserIds: string[] }) =>
        shared.shouldSkipAutoInsights({
          householdDisabled: state.householdOff,
          flags: state.flags,
          filterUserIds: scope.filterUserIds,
          actorUserId: scope.actorUserId,
        }),
    ),
  };
});
vi.mock("@/lib/household/ledger-scope", () => ({
  resolveHouseholdLedgerScope: vi.fn(
    async (actorUserId: string, filter: { kind: string; userId?: string }) => ({
      filterUserIds:
        filter.kind === "me"
          ? [actorUserId]
          : filter.kind === "person"
            ? [filter.userId]
            : state.members,
    }),
  ),
}));
vi.mock("@/lib/captain/ai/ai-assistant", () => ({
  resolveXaiKeyForScope: vi.fn(async () => ({ kind: "env", apiKey: "key" })),
  reserveAiTaskBudget: vi.fn(async () => ({
    recordUsage: vi.fn(async () => {}),
    release: vi.fn(async () => {}),
  })),
  recordAiChatFailure: vi.fn(async () => {}),
}));
vi.mock("@/lib/captain/ai/ai-task-registry", () => ({
  aiTaskMaxOutputTokens: () => 100,
  reasoningEffortForTaskModel: () => undefined,
  resolveAiTaskModelId: vi.fn(async () => "grok-4.3"),
}));
vi.mock("@/lib/captain/ai/xai-client", () => ({
  createCaptainXaiProvider: () => (id: string) => id,
}));
vi.mock("@/lib/captain/ai/ai-key-scope", () => ({
  aiBankAccountIncludesOtherPeople: vi.fn(async () => state.otherMembers),
  aiPersonFilterIncludesOtherPeople: vi.fn(async () => state.otherMembers),
}));
vi.mock("@/lib/captain/integrations/xai-integration-shared", async (orig) => ({
  ...(await orig<
    typeof import("@/lib/captain/integrations/xai-integration-shared")
  >()),
  buildXaiProviderOptions: () => undefined,
}));
vi.mock("@/lib/rate-limit", () => ({
  consumeUserRateLimit: vi.fn(async () => {}),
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
vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { generateText } from "ai";
import { analyzeBankCsv } from "@/lib/captain/ai/bank-csv-analyze";
import { suggestAisMapLinksWithGrok } from "@/lib/captain/bank-ais/bank-ais-map-suggest-grok";
import { categorizeAmazonReceiptTitles } from "@/lib/captain/budget/budget-receipt-leftover";

const tx = {
  id: "t1",
  date: "2026-09-01",
  description: "Qzxv Unmatched POS",
  amount: 12.5,
  currency: "EUR",
  flow: "expense" as const,
};

const receiptItem = {
  sourceHash: "h1",
  title: "Qzxv obscure widget",
  totalOwed: 9.99,
  department: null,
} as never;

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

type PathRun = {
  name: string;
  /** Runs the path; `othersInView` toggles the household view. */
  run: (othersInView: boolean) => Promise<unknown>;
  /** The local result when Grok is skipped. */
  assertLocal: (result: unknown) => void;
};

const paths: PathRun[] = [
  {
    name: "CSV categorise (4)",
    run: async (othersInView) => {
      state.otherMembers = othersInView;
      return analyzeBankCsv(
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
    },
    assertLocal: (result) => {
      const outcome = result as { result: { source: string } };
      expect(outcome.result.source).toBe("local");
    },
  },
  {
    name: "Amazon receipt leftovers (6)",
    run: async (othersInView) =>
      categorizeAmazonReceiptTitles(
        "u1",
        [receiptItem],
        othersInView ? { kind: "all" } : { kind: "me" },
      ),
    assertLocal: (result) => {
      expect((result as Map<string, string>).get("h1")).toBe("Other");
    },
  },
  {
    name: "AIS map suggest (7)",
    run: async (othersInView) =>
      suggestAisMapLinksWithGrok("u1", remotes, candidates, "de", {
        includesOtherMembers: othersInView,
        personFilter: othersInView ? { kind: "all" } : { kind: "me" },
      }),
    assertLocal: (result) => {
      expect(result).toBeNull();
    },
  },
];

beforeEach(() => {
  vi.mocked(generateText).mockReset();
  vi.mocked(generateText).mockRejectedValue(new Error("stop after call"));
  state.householdOff = false;
  state.flags = {};
  state.members = ["u1", "u2"];
  state.otherMembers = false;
});

describe.each(paths)("automatic Grok: $name", (path) => {
  it("control: nobody opted out reaches Grok", async () => {
    await path.run(false);
    expect(generateText).toHaveBeenCalled();
  });

  it("personal opt-out of the actor: no xAI call, local result", async () => {
    state.flags = { u1: true };
    const result = await path.run(false);
    expect(generateText).not.toHaveBeenCalled();
    path.assertLocal(result);
  });

  it("household switch on: no xAI call, local result", async () => {
    state.householdOff = true;
    const result = await path.run(true);
    expect(generateText).not.toHaveBeenCalled();
    path.assertLocal(result);
  });

  it("another member in view opted out: no xAI call", async () => {
    state.flags = { u2: true };
    const result = await path.run(true);
    expect(generateText).not.toHaveBeenCalled();
    path.assertLocal(result);
  });

  it("another member opted out but only own data in view: Grok runs", async () => {
    state.flags = { u2: true };
    await path.run(false);
    expect(generateText).toHaveBeenCalled();
  });
});

/**
 * P0 (BYOK own-data only) for CSV uploads. Own key only when the
 * auto-matched import account is the uploader's own and labelled mine or
 * unassigned. Another member's, joint/partner, unknown or no account →
 * platform key, or local categorisation with no charge.
 * A Grok category on an open line is a proposal. It is not booked.
 * Real analyzeBankCsv + aiBankAccountIncludesOtherPeople; the DB is an
 * in-memory table of synthetic accounts (L-33: fake ids, fake keys).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type FakeAccount = { id: string; userId: string; attribution: string };
const accountsTable: FakeAccount[] = [];
let dbThrows = false;
const dbLookups: string[] = [];

vi.mock("server-only", () => ({}));
vi.mock("drizzle-orm", async (importOriginal) => {
  const actual = await importOriginal<typeof import("drizzle-orm")>();
  return {
    ...actual,
    eq: (col: { name: string }, value: unknown) => ({ col: col.name, value }),
    inArray: (col: { name: string }, values: unknown[]) => ({
      col: col.name,
      values,
    }),
    and: (...conds: unknown[]) => conds,
  };
});
vi.mock("@/lib/db", () => ({
  withUserDb: async (userId: string, fn: (db: unknown) => unknown) => {
    dbLookups.push(userId);
    if (dbThrows) throw new Error("db down");
    let conds: { col: string; value?: unknown; values?: unknown[] }[] = [];
    const chain = {
      select: () => chain,
      from: () => chain,
      where: (c: unknown) => {
        conds = (Array.isArray(c) ? c : [c]) as typeof conds;
        return chain;
      },
      limit: async () =>
        accountsTable.filter((row) =>
          conds.every((c) =>
            c.col === "id"
              ? row.id === c.value
              : c.col === "user_id"
                ? row.userId === c.value
                : c.col === "attribution"
                  ? (c.values ?? []).includes(row.attribution)
                  : false,
          ),
        ),
    };
    return fn(chain);
  },
}));
/** Household members of the uploader ("all" scope). */
let householdMembers: string[] = ["user-mara"];
let ledgerThrows = false;
// analyzeBankCsv meters analyze_csv right before a model call.
vi.mock("@/lib/rate-limit", () => ({
  consumeUserRateLimit: vi.fn(async () => undefined),
}));
vi.mock("@/lib/household/ledger-scope", () => ({
  resolveHouseholdLedgerScope: vi.fn(async (actorUserId: string) => {
    if (ledgerThrows) throw new Error("ledger down");
    return { actorUserId, filterUserIds: householdMembers };
  }),
}));
vi.mock("@/lib/captain/ai/skip-automatic-grok", () => ({
  skipAutomaticGrok: vi.fn(async () => false),
}));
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
vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { generateText } from "ai";
import {
  reserveAiTaskBudget,
  resolveXaiKeyForScope,
} from "@/lib/captain/ai/ai-assistant";
import { chooseXaiKeyForScope } from "@/lib/captain/ai/ai-key-scope-shared";
import { analyzeBankCsv } from "@/lib/captain/ai/bank-csv-analyze";
import { createCaptainXaiProvider } from "@/lib/captain/ai/xai-client";
import { analyzeCsvRequestSchema } from "@/lib/validations";

const MARA_KEY = "xai-test-byok-mara";
const PLATFORM_KEY = "xai-test-platform";

const upload = (importAccountId?: string | null) =>
  ({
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
        flow: "expense",
      },
    ],
    listedAccounts: [],
    ...(importAccountId === undefined ? {} : { importAccountId }),
  }) as never;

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
  accountsTable.length = 0;
  accountsTable.push(
    { id: "acct-mara-giro", userId: "user-mara", attribution: "mine" },
    { id: "acct-mara-new", userId: "user-mara", attribution: "unassigned" },
    { id: "acct-mara-joint", userId: "user-mara", attribution: "joint" },
    { id: "acct-mara-partner", userId: "user-mara", attribution: "partner" },
    { id: "acct-tom-giro", userId: "user-tom", attribution: "mine" },
  );
  dbThrows = false;
  dbLookups.length = 0;
  householdMembers = ["user-mara"];
  ledgerThrows = false;
  vi.mocked(generateText).mockReset();
  vi.mocked(generateText).mockResolvedValue({
    output: { headline: "h", summaryMarkdown: "s", rows: [] },
    usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
  } as never);
  vi.mocked(resolveXaiKeyForScope).mockReset();
  vi.mocked(createCaptainXaiProvider).mockClear();
  vi.mocked(reserveAiTaskBudget).mockClear();
});

describe("CSV upload: own key only for the uploader's own mine/unassigned account", () => {
  it.each(["acct-mara-giro", "acct-mara-new"])(
    "%s (own, mine/unassigned) → own key",
    async (accountId) => {
      keys(true);
      await analyzeBankCsv("user-mara", upload(accountId), "en");
      expect(resolveXaiKeyForScope).toHaveBeenCalledWith("user-mara", {
        includesOtherMembers: false,
      });
      expect(createCaptainXaiProvider).toHaveBeenCalledWith(MARA_KEY);
    },
  );

  it.each([
    ["another member's account", "acct-tom-giro"],
    ["own joint account", "acct-mara-joint"],
    ["own partner account", "acct-mara-partner"],
    ["unknown account", "acct-does-not-exist"],
  ])("%s + platform key → platform key", async (_name, accountId) => {
    keys(true);
    await analyzeBankCsv("user-mara", upload(accountId), "en");
    expect(resolveXaiKeyForScope).toHaveBeenCalledWith("user-mara", {
      includesOtherMembers: true,
    });
    expect(createCaptainXaiProvider).toHaveBeenCalledWith(PLATFORM_KEY);
    expect(createCaptainXaiProvider).not.toHaveBeenCalledWith(MARA_KEY);
  });

  it.each([
    ["another member's account", "acct-tom-giro"],
    ["own joint account", "acct-mara-joint"],
    ["own partner account", "acct-mara-partner"],
    ["unknown account", "acct-does-not-exist"],
  ])(
    "%s + only the own key → local categorisation, no charge",
    async (_name, accountId) => {
      keys(false);
      const outcome = await analyzeBankCsv(
        "user-mara",
        upload(accountId),
        "en",
      );
      expect(outcome.skipReason).toBe("not_configured");
      expect(outcome.result.rows[0]?.category).toBe("Other");
      expect(outcome.result.rows[0]?.suggestedCategory).toBeUndefined();
      expect(reserveAiTaskBudget).not.toHaveBeenCalled();
      expect(generateText).not.toHaveBeenCalled();
      expect(createCaptainXaiProvider).not.toHaveBeenCalled();
    },
  );

  describe("no file-matched account (null or absent)", () => {
    const soloOnlyMine = () => {
      accountsTable.splice(
        0,
        accountsTable.length,
        { id: "acct-mara-giro", userId: "user-mara", attribution: "mine" },
        { id: "acct-mara-new", userId: "user-mara", attribution: "unassigned" },
      );
    };

    it.each([
      ["absent", undefined],
      ["null", null],
    ])(
      "Solo, no joint/partner accounts (%s) → own key",
      async (_name, accountId) => {
        soloOnlyMine();
        keys(true);
        await analyzeBankCsv("user-mara", upload(accountId), "en");
        expect(resolveXaiKeyForScope).toHaveBeenCalledWith("user-mara", {
          includesOtherMembers: false,
        });
        expect(createCaptainXaiProvider).toHaveBeenCalledWith(MARA_KEY);
      },
    );

    it("Solo with a joint/partner-labelled account → local, no charge", async () => {
      keys(false);
      const outcome = await analyzeBankCsv("user-mara", upload(null), "en");
      expect(resolveXaiKeyForScope).toHaveBeenCalledWith("user-mara", {
        includesOtherMembers: true,
      });
      expect(outcome.skipReason).toBe("not_configured");
      expect(outcome.result.rows[0]?.category).toBe("Other");
      expect(generateText).not.toHaveBeenCalled();
      expect(reserveAiTaskBudget).not.toHaveBeenCalled();
    });

    it("another household member → platform key, never the own key", async () => {
      soloOnlyMine();
      householdMembers = ["user-mara", "user-tom"];
      keys(true);
      await analyzeBankCsv("user-mara", upload(null), "en");
      expect(resolveXaiKeyForScope).toHaveBeenCalledWith("user-mara", {
        includesOtherMembers: true,
      });
      expect(createCaptainXaiProvider).toHaveBeenCalledWith(PLATFORM_KEY);
      expect(createCaptainXaiProvider).not.toHaveBeenCalledWith(MARA_KEY);
    });

    it("household lookup error → others (fail closed)", async () => {
      soloOnlyMine();
      ledgerThrows = true;
      keys(false);
      const outcome = await analyzeBankCsv("user-mara", upload(null), "en");
      expect(outcome.skipReason).toBe("not_configured");
      expect(outcome.result.rows[0]?.category).toBe("Other");
      expect(generateText).not.toHaveBeenCalled();
    });

    it("account lookup error → others (fail closed)", async () => {
      soloOnlyMine();
      dbThrows = true;
      keys(false);
      const outcome = await analyzeBankCsv("user-mara", upload(null), "en");
      expect(outcome.skipReason).toBe("not_configured");
      expect(generateText).not.toHaveBeenCalled();
    });
  });

  it("account lookup error → fail closed", async () => {
    keys(true);
    dbThrows = true;
    await analyzeBankCsv("user-mara", upload("acct-mara-giro"), "en");
    expect(createCaptainXaiProvider).toHaveBeenCalledWith(PLATFORM_KEY);
    expect(createCaptainXaiProvider).not.toHaveBeenCalledWith(MARA_KEY);
  });

  it("does not book a Grok category without confirm", async () => {
    keys(true);
    vi.mocked(generateText).mockResolvedValue({
      output: {
        headline: "h",
        summaryMarkdown: "s",
        rows: [{ id: "r0", category: "Groceries", flags: [] }],
      },
      usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
    } as never);
    const outcome = await analyzeBankCsv(
      "user-mara",
      upload("acct-mara-giro"),
      "en",
    );
    const row = outcome.result.rows[0];
    expect(generateText).toHaveBeenCalled();
    expect(row?.category).toBe("Other");
    expect(row?.suggestedCategory).toBe("Groceries");
    expect(row?.suggestionDelta).not.toBeUndefined();
    expect(row?.applied).not.toBe(true);
  });

  it("the account id is never sent to the model", async () => {
    keys(true);
    await analyzeBankCsv("user-mara", upload("acct-mara-giro"), "en");
    const prompts = vi
      .mocked(generateText)
      .mock.calls.map((c) => JSON.stringify(c[0]));
    expect(prompts.length).toBeGreaterThan(0);
    expect(prompts.every((p) => !p.includes("acct-mara-giro"))).toBe(true);
  });
});

describe("analyzeCsvRequestSchema importAccountId", () => {
  const body = {
    year: 2026,
    month: 9,
    format: "generic",
    transactions: [
      {
        id: "r0",
        date: "2026-09-03",
        description: "Qzxv",
        amount: 1,
        currency: "EUR",
        flow: "expense",
      },
    ],
  };

  it("accepts a UUID, null or no field", () => {
    for (const importAccountId of [
      "3f2b8c1e-4d5a-4b6c-9e7f-0a1b2c3d4e5f",
      null,
      undefined,
    ]) {
      expect(
        analyzeCsvRequestSchema.safeParse({ ...body, importAccountId }).success,
      ).toBe(true);
    }
  });

  it("rejects anything that is not a UUID (S3-E)", () => {
    for (const importAccountId of ["", "acct-mara-giro", "x".repeat(36), 42]) {
      expect(
        analyzeCsvRequestSchema.safeParse({ ...body, importAccountId }).success,
      ).toBe(false);
    }
  });
});

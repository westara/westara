/**
 * Gates and the 24 h cap for automatic Übersicht phrasing (P3 §6, Legal C2).
 * Database calls are faked here; the real conditional upsert is exercised
 * against Postgres in `overview-insight-states.db.test.ts`.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const MARA = "00000000-0000-4000-8000-00000000000a";
const TOM = "00000000-0000-4000-8000-00000000000b";

const h = vi.hoisted(() => ({
  switchOn: true,
  platformKey: "platform-key-placeholder" as string | null,
  aiInsights: true,
  skip: false,
  claimRows: [{ id: "row" }] as { id: string }[],
  claims: [] as { setWhere: unknown; values: Record<string, unknown> }[],
  stored: [] as unknown[],
  modelCalls: 0,
  modelThrows: false,
  usage: [] as Record<string, unknown>[],
  skipArgs: [] as unknown[],
  planResolves: true,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: (fn: () => unknown) => fn() }));
vi.mock("@/lib/ops/platform-runtime-settings", () => ({
  getPlatformRuntimeSettings: vi.fn(async () => ({
    flags: { overviewInsightsPhrasing: h.switchOn ? true : null },
  })),
}));
vi.mock("@/lib/entitlements/catalog-shared", () => ({
  hasFeatureAccess: vi.fn(() => h.aiInsights),
}));
vi.mock("@/lib/entitlements/resolve", () => ({
  getEntitlementsForUser: vi.fn(async () => (h.planResolves ? {} : null)),
}));
vi.mock("@/lib/captain/ai/ai-assistant", () => ({
  requirePlatformXaiApiKey: vi.fn(async () => h.platformKey),
  recordAiChatUsage: vi.fn(
    async (_u: string, record: Record<string, unknown>) => {
      h.usage.push(record);
    },
  ),
  recordAiChatFailure: vi.fn(async () => undefined),
}));
vi.mock("@/lib/captain/ai/ai-auto-insights-gate", () => ({
  skipAutomaticAiInsights: vi.fn(async (args: unknown) => {
    h.skipArgs.push(args);
    return h.skip;
  }),
}));
vi.mock("@/lib/captain/ai/ai-task-registry", () => ({
  resolveAiTaskModel: vi.fn(async () => ({ modelId: "grok-test" })),
  aiTaskMaxOutputTokens: vi.fn(() => 400),
}));
vi.mock("@/lib/captain/ai/xai-client", () => ({
  createCaptainXaiProvider: vi.fn(() => (id: string) => ({ id })),
}));
vi.mock("ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("ai")>()),
  Output: { object: (x: unknown) => x },
  generateText: vi.fn(async () => {
    h.modelCalls += 1;
    if (h.modelThrows) throw new Error("upstream");
    return {
      output: {
        items: [
          {
            id: "sub-00000002",
            text: "Abos laufen weiter: 120,00 € pro Jahr.",
          },
        ],
      },
      usage: { inputTokens: 10, outputTokens: 10 },
    };
  }),
}));
vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/lib/db", () => ({
  withUserDb: vi.fn(async (_userId: string, fn: (db: unknown) => unknown) =>
    fn({
      insert: () => ({
        values: (values: Record<string, unknown>) => ({
          onConflictDoUpdate: (cfg: { setWhere: unknown }) => ({
            returning: async () => {
              h.claims.push({ setWhere: cfg.setWhere, values });
              return h.claimRows;
            },
          }),
        }),
      }),
      update: () => ({
        set: (patch: { result: unknown }) => ({
          where: async () => {
            h.stored.push(patch.result);
          },
        }),
      }),
    }),
  ),
}));

import {
  overviewPhrasingAllowed,
  overviewPhrasingCacheScope,
  runOverviewPhrasing,
} from "@/lib/captain/ai/overview-insights-phrasing";

const ENTITLEMENTS = {} as never;
const ITEMS = [
  {
    id: "sub-00000002",
    kind: "subscriptions_yearly" as const,
    number: "120,00 €",
  },
];

beforeEach(() => {
  h.switchOn = true;
  h.platformKey = "platform-key-placeholder";
  h.aiInsights = true;
  h.skip = false;
  h.claimRows = [{ id: "row" }];
  h.claims.length = 0;
  h.stored.length = 0;
  h.modelCalls = 0;
  h.modelThrows = false;
  h.usage.length = 0;
  h.skipArgs.length = 0;
  h.planResolves = true;
});

const gate = (
  overrides: Partial<Parameters<typeof overviewPhrasingAllowed>[0]> = {},
) =>
  overviewPhrasingAllowed({
    actorUserId: MARA,
    locale: "de",
    entitlements: ENTITLEMENTS,
    filterUserIds: [MARA],
    ...overrides,
  });

describe("overviewPhrasingAllowed (all gates)", () => {
  it("passes only when every gate holds", async () => {
    expect(await gate()).toBe(true);
    expect(await gate({ locale: "en" })).toBe(true);
  });

  it("switch off → templates", async () => {
    h.switchOn = false;
    expect(await gate()).toBe(false);
  });

  it("non-DE/EN locale → templates", async () => {
    for (const locale of [
      "fr",
      "es",
      "it",
      "nl",
      "pl",
      "pt",
      "da",
      "el",
      "ru",
    ]) {
      expect(await gate({ locale })).toBe(false);
    }
  });

  it("plan without ai_insights → templates", async () => {
    h.aiInsights = false;
    expect(await gate()).toBe(false);
    h.aiInsights = true;
    expect(await gate({ entitlements: null })).toBe(false);
  });

  it("BYOK-only user (no platform key) → no model call", async () => {
    h.platformKey = null;
    expect(await gate()).toBe(false);
    expect(
      await runOverviewPhrasing({
        userId: MARA,
        scopeKey: "me",
        locale: "de",
        fingerprint: "f",
        items: ITEMS,
        filterUserIds: [MARA],
      }),
    ).toBe("failed");
    expect(h.modelCalls).toBe(0);
  });

  it("partner opted out + All → templates (P2 gate sees both people)", async () => {
    h.skip = true;
    expect(await gate({ filterUserIds: [MARA, TOM] })).toBe(false);
    expect(h.skipArgs).toEqual([
      { actorUserId: MARA, filterUserIds: [MARA, TOM] },
    ]);
  });
});

describe("runOverviewPhrasing (hard 24 h cap)", () => {
  const run = () =>
    runOverviewPhrasing({
      userId: MARA,
      scopeKey: "all",
      locale: "de",
      fingerprint: "f1",
      items: ITEMS,
      filterUserIds: [MARA, TOM],
    });

  it("claims the attempt in the database before calling the model", async () => {
    expect(await run()).toBe("ok");
    expect(h.claims).toHaveLength(1);
    expect(h.claims[0]?.values).toMatchObject({
      userId: MARA,
      scope: overviewPhrasingCacheScope("all"),
      dataFingerprint: "f1",
    });
    expect(h.claims[0]?.setWhere).toBeTruthy();
    expect(h.modelCalls).toBe(1);
    expect(h.stored.at(-1)).toMatchObject({ status: "ok" });
    expect(h.usage[0]).toMatchObject({
      task: "overview_insights",
      keySource: "env",
      billed: false,
    });
  });

  it("a failed call still counts; the next request within 24 h makes no call", async () => {
    h.modelThrows = true;
    expect(await run()).toBe("failed");
    expect(h.stored.at(-1)).toMatchObject({ status: "failed" });
    expect(h.modelCalls).toBe(1);
    // Second device/session: the conditional upsert returns no row.
    h.claimRows = [];
    h.modelThrows = false;
    expect(await run()).toBe("skipped");
    expect(h.modelCalls).toBe(1);
  });

  it("re-checks objections at run time: an opt-out since render → no claim, no call", async () => {
    h.skip = true;
    expect(await run()).toBe("skipped");
    expect(h.claims).toHaveLength(0);
    expect(h.modelCalls).toBe(0);
    expect(h.skipArgs.at(-1)).toEqual({
      actorUserId: MARA,
      filterUserIds: [MARA, TOM],
    });
  });

  it("re-checks the Ops switch at run time: switched off since render → no claim, no call", async () => {
    h.switchOn = false;
    expect(await run()).toBe("skipped");
    expect(h.claims).toHaveLength(0);
    expect(h.modelCalls).toBe(0);
  });

  it("re-checks the plan at run time: downgraded or unresolved → no claim, no call", async () => {
    h.aiInsights = false;
    expect(await run()).toBe("skipped");
    h.aiInsights = true;
    h.planResolves = false;
    expect(await run()).toBe("skipped");
    expect(h.claims).toHaveLength(0);
    expect(h.modelCalls).toBe(0);
  });

  it("rejects model text that fails the validator (falls back to template)", async () => {
    const { generateText } = await import("ai");
    vi.mocked(generateText).mockResolvedValueOnce({
      output: {
        items: [{ id: "sub-00000002", text: "Deine Abos: 120,00 €." }],
      },
      usage: {},
    } as never);
    expect(await run()).toBe("failed");
    expect(h.stored.at(-1)).toMatchObject({ status: "failed", items: [] });
  });
});

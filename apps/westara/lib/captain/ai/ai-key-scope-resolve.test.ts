/**
 * P0 (BYOK own-data only): real resolveXaiKeyForScope / requireXaiApiKeyForScope
 * and aiScopeIncludesOtherPeople. Synthetic fixtures only (L-33): fake user ids
 * user-mara (stores her own xAI key) and user-tom, fake key strings.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const settings = new Map<string, { apiKey?: string | null }>();
let entitlements: { planId: string; billingMode: string } | null = null;
let sharedAccountRows: { id: string }[] = [];
/** Host-account lookup result (attribution query); null → shared rows. */
let hostAccountRows: { attribution: string }[] | null = null;
let dbThrows = false;
let dbError: unknown = null;

vi.mock("@/lib/db", () => ({
  withUserDb: async (_userId: string, fn: (db: unknown) => unknown) => {
    if (dbThrows) throw dbError ?? new Error("db down");
    const chain = {
      select: () => chain,
      from: () => chain,
      where: () => chain,
      limit: async () => hostAccountRows ?? sharedAccountRows,
    };
    return fn(chain);
  },
  withServiceDb: vi.fn(),
  withServiceDbTransaction: vi.fn(),
}));
vi.mock("@/lib/deployment/mode", () => ({
  isSaaS: () => true,
  isSovereign: () => false,
}));
vi.mock("@/lib/captain/profile/user-settings", () => ({
  getXaiIntegrationSettings: vi.fn(async (userId: string) => ({
    apiKey: settings.get(userId)?.apiKey ?? null,
  })),
}));
vi.mock("@/lib/entitlements/resolve", () => ({
  getEntitlementsForUser: vi.fn(async () => entitlements),
}));
vi.mock("@/lib/entitlements/enforce", () => ({
  assertPrimaryHouseholdFeature: vi.fn(async () => {}),
  assertPrimaryHouseholdAiMonthlyBudget: vi.fn(async () => {}),
  resolveDataScopeHouseholdEntitlements: vi.fn(async () => null),
}));
vi.mock("@/lib/ops/platform-policy", () => ({
  policyPlatformGrokEnabled: () => true,
}));
vi.mock("@/lib/ops/platform-runtime-settings", () => ({
  withPlatformPolicy: async (fn: () => unknown) => fn(),
}));
vi.mock("@/lib/household/ledger-scope", () => ({
  resolveHouseholdLedgerScope: vi.fn(
    async (actorUserId: string, filter: { kind: string; userId?: string }) => ({
      actorUserId,
      filterUserIds:
        filter.kind === "all"
          ? ["user-mara", "user-tom"]
          : filter.kind === "person"
            ? [filter.userId]
            : [actorUserId],
    }),
  ),
}));

import { DomainError } from "@/lib/api/domain-error-shared";
import {
  requireXaiApiKeyForScope,
  resolveXaiKeyForScope,
} from "@/lib/captain/ai/ai-assistant";
import {
  aiBankAccountIncludesOtherPeople,
  aiPersonFilterIncludesOtherPeople,
  aiScopeIncludesOtherPeople,
  keyScopeLookupErrorTag,
} from "@/lib/captain/ai/ai-key-scope";
import { AI_BYOK_HOUSEHOLD_SCOPE } from "@/lib/captain/ai/ai-key-scope-shared";

const MARA_KEY = "xai-test-byok-mara";
const PLATFORM_KEY = "xai-test-platform";

beforeEach(() => {
  hostAccountRows = null;
  settings.clear();
  settings.set("user-mara", { apiKey: MARA_KEY });
  entitlements = null;
  sharedAccountRows = [];
  dbThrows = false;
  dbError = null;
  vi.stubEnv("XAI_API_KEY", PLATFORM_KEY);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("resolveXaiKeyForScope", () => {
  it("own data: Mara's own key", async () => {
    await expect(
      resolveXaiKeyForScope("user-mara", { includesOtherMembers: false }),
    ).resolves.toEqual({ kind: "user", apiKey: MARA_KEY });
  });

  it("household data, plan without included Grok: no key (never Mara's)", async () => {
    await expect(
      resolveXaiKeyForScope("user-mara", { includesOtherMembers: true }),
    ).resolves.toEqual({ kind: "none", reason: "byok_household_scope" });
  });

  it("household data, Family plan: platform key, not Mara's", async () => {
    entitlements = { planId: "saas_family", billingMode: "subscription" };
    await expect(
      resolveXaiKeyForScope("user-mara", { includesOtherMembers: true }),
    ).resolves.toEqual({ kind: "env", apiKey: PLATFORM_KEY });
  });

  it("Tom without own key keeps the platform path", async () => {
    entitlements = { planId: "saas_family", billingMode: "subscription" };
    await expect(
      resolveXaiKeyForScope("user-tom", { includesOtherMembers: true }),
    ).resolves.toEqual({ kind: "env", apiKey: PLATFORM_KEY });
    entitlements = null;
    await expect(
      resolveXaiKeyForScope("user-tom", { includesOtherMembers: false }),
    ).resolves.toEqual({ kind: "none", reason: "no_key" });
  });
});

describe("requireXaiApiKeyForScope", () => {
  it("throws AI_BYOK_HOUSEHOLD_SCOPE (409) instead of using Mara's key", async () => {
    const err = await requireXaiApiKeyForScope("user-mara", {
      includesOtherMembers: true,
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(DomainError);
    expect((err as DomainError).code).toBe(AI_BYOK_HOUSEHOLD_SCOPE);
    expect((err as DomainError).httpStatus).toBe(409);
  });

  it("returns key and source for own data", async () => {
    await expect(
      requireXaiApiKeyForScope("user-mara", { includesOtherMembers: false }),
    ).resolves.toEqual({ apiKey: MARA_KEY, source: "user" });
  });

  it("keeps the plain no-key error when nobody has a key", async () => {
    await expect(
      requireXaiApiKeyForScope("user-tom", { includesOtherMembers: true }),
    ).rejects.toThrow(/No xAI API key configured/);
  });
});

describe("aiScopeIncludesOtherPeople", () => {
  it("another member in scope → true without a DB read", async () => {
    dbThrows = true;
    await expect(
      aiScopeIncludesOtherPeople({
        actorUserId: "user-mara",
        filterUserIds: ["user-mara", "user-tom"],
      }),
    ).resolves.toBe(true);
  });

  it("own scope without joint/partner accounts → false", async () => {
    await expect(
      aiScopeIncludesOtherPeople({
        actorUserId: "user-mara",
        filterUserIds: ["user-mara"],
      }),
    ).resolves.toBe(false);
  });

  it("own scope with a joint/partner-labelled account → true", async () => {
    sharedAccountRows = [{ id: "acct-joint-1" }];
    await expect(
      aiScopeIncludesOtherPeople({
        actorUserId: "user-mara",
        filterUserIds: ["user-mara"],
      }),
    ).resolves.toBe(true);
  });

  it("fails closed when the lookup errors", async () => {
    dbThrows = true;
    await expect(
      aiScopeIncludesOtherPeople({
        actorUserId: "user-mara",
        filterUserIds: ["user-mara"],
      }),
    ).resolves.toBe(true);
  });

  it("person chips: All and Tom include others, Me does not", async () => {
    await expect(
      aiPersonFilterIncludesOtherPeople("user-mara", { kind: "all" }),
    ).resolves.toBe(true);
    await expect(
      aiPersonFilterIncludesOtherPeople("user-mara", {
        kind: "person",
        userId: "user-tom",
      }),
    ).resolves.toBe(true);
    await expect(
      aiPersonFilterIncludesOtherPeople("user-mara", { kind: "me" }),
    ).resolves.toBe(false);
  });
});

describe("aiBankAccountIncludesOtherPeople (AIS sync auto-categorize, S1-1)", () => {
  it("actor ≠ data owner (Mara syncs Tom's connection) → others, no lookup", async () => {
    dbThrows = true; // proves no DB lookup is needed
    await expect(
      aiBankAccountIncludesOtherPeople({
        actorUserId: "user-mara",
        dataUserId: "user-tom",
        hostAccountId: "acct-tom-giro",
      }),
    ).resolves.toBe(true);
  });

  it.each(["joint", "partner"])(
    "own connection, host account labelled %s → others",
    async (attribution) => {
      hostAccountRows = [{ attribution }];
      await expect(
        aiBankAccountIncludesOtherPeople({
          actorUserId: "user-mara",
          dataUserId: "user-mara",
          hostAccountId: "acct-mara-joint",
        }),
      ).resolves.toBe(true);
    },
  );

  it.each(["mine", "unassigned"])(
    "own connection, host account labelled %s → own data",
    async (attribution) => {
      hostAccountRows = [{ attribution }];
      await expect(
        aiBankAccountIncludesOtherPeople({
          actorUserId: "user-mara",
          dataUserId: "user-mara",
          hostAccountId: "acct-mara-giro",
        }),
      ).resolves.toBe(false);
    },
  );

  it("host account not found for the actor → others (fail closed)", async () => {
    hostAccountRows = [];
    await expect(
      aiBankAccountIncludesOtherPeople({
        actorUserId: "user-mara",
        dataUserId: "user-mara",
        hostAccountId: "acct-unknown",
      }),
    ).resolves.toBe(true);
  });

  it("lookup error → others (fail closed)", async () => {
    dbThrows = true;
    await expect(
      aiBankAccountIncludesOtherPeople({
        actorUserId: "user-mara",
        dataUserId: "user-mara",
        hostAccountId: "acct-mara-giro",
      }),
    ).resolves.toBe(true);
  });

  it("no host account → any joint/partner account of the actor counts", async () => {
    sharedAccountRows = [{ id: "acct-mara-joint" }];
    await expect(
      aiBankAccountIncludesOtherPeople({
        actorUserId: "user-mara",
        dataUserId: "user-mara",
        hostAccountId: null,
      }),
    ).resolves.toBe(true);
    sharedAccountRows = [];
    await expect(
      aiBankAccountIncludesOtherPeople({
        actorUserId: "user-mara",
        dataUserId: "user-mara",
        hostAccountId: null,
      }),
    ).resolves.toBe(false);
  });
});

describe("lookup failure logging (S3-E)", () => {
  /** Shaped like a driver query error: message carries the query params. */
  const driverError = () => {
    const err = new Error(
      'Failed query: select "attribution" from "accounts" where ("id" = $1 and "user_id" = $2)\nparams: acct-qzxv-1,user-mara',
      {
        cause: { code: "22P02", message: "invalid input syntax for type uuid" },
      },
    );
    err.name = "DrizzleQueryError";
    return err;
  };

  it("keeps only the error class and a short code", () => {
    expect(keyScopeLookupErrorTag(driverError())).toEqual({
      name: "DrizzleQueryError",
      code: "22P02",
    });
    expect(keyScopeLookupErrorTag("boom")).toEqual({ name: "string" });
    expect(
      keyScopeLookupErrorTag({ code: "params: acct-qzxv-1,user-mara" }),
    ).toEqual({ name: "object" });
  });

  it("host-account lookup error: fails closed and logs no ids or params", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    dbThrows = true;
    dbError = driverError();
    await expect(
      aiBankAccountIncludesOtherPeople({
        actorUserId: "user-mara",
        dataUserId: "user-mara",
        hostAccountId: "acct-qzxv-1",
      }),
    ).resolves.toBe(true);
    await expect(
      aiScopeIncludesOtherPeople({
        actorUserId: "user-mara",
        filterUserIds: ["user-mara"],
      }),
    ).resolves.toBe(true);
    expect(spy).toHaveBeenCalledTimes(2);
    const logged = JSON.stringify(spy.mock.calls);
    expect(logged).not.toMatch(/acct-qzxv-1|user-mara|params|Failed query/);
    expect(logged).toContain("host_account");
    expect(logged).toContain("shared_account");
    spy.mockRestore();
  });
});

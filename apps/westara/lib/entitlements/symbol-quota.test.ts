import { beforeEach, describe, expect, it, vi } from "vitest";

import type { EntitlementSnapshot } from "@/lib/entitlements/catalog-shared";
import { getPlanDefinition } from "@/lib/entitlements/plans-shared";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  sovereign: false,
  planId: "saas_free" as EntitlementSnapshot["planId"],
  heldSymbols: [] as string[],
  household: { id: "hh-1", ownerId: "owner-1" } as {
    id: string;
    ownerId: string;
  } | null,
}));

vi.mock("@/lib/deployment/mode", () => ({
  isSovereign: () => mocks.sovereign,
  isSaaS: () => !mocks.sovereign,
}));
vi.mock("@/lib/entitlements/household", () => ({
  getHouseholdForDataScope: vi.fn(async () => mocks.household),
  getPrimaryHouseholdForUser: vi.fn(async () => mocks.household),
}));
vi.mock("@/lib/entitlements/resolve", () => ({
  getEntitlementsForHousehold: vi.fn(async () => {
    const plan = getPlanDefinition(mocks.planId);
    return {
      planId: mocks.planId,
      billingMode: "subscription",
      features: { ...plan.features },
      quotas: { ...plan.quotas },
      supporterTier: "none",
      source: "plan",
    } satisfies EntitlementSnapshot;
  }),
}));

// `inArray` filtering is emulated by the test: the second query passes a
// candidate list, the first counts everything.
const queryFilter = vi.hoisted(() => ({ candidates: null as string[] | null }));
vi.mock("drizzle-orm", async () => {
  const actual =
    await vi.importActual<typeof import("drizzle-orm")>("drizzle-orm");
  return {
    ...actual,
    inArray: (column: unknown, values: string[]) => {
      queryFilter.candidates = values;
      return actual.inArray(column as never, values);
    },
  };
});
vi.mock("@/lib/db", () => ({
  withServiceDb: async (fn: (db: unknown) => Promise<unknown>) =>
    fn({
      selectDistinct: () => ({
        from: () => ({
          where: async () => {
            const candidates = queryFilter.candidates;
            queryFilter.candidates = null;
            return mocks.heldSymbols
              .filter((s) => !candidates || candidates.includes(s))
              .map((symbol) => ({ symbol }));
          },
        }),
      }),
    }),
}));

import { EntitlementError } from "@/lib/entitlements/access";
import {
  assertSymbolQuotaForNewSymbols,
  assertSymbolQuotaForSymbols,
  normalizeQuotaSymbols,
} from "@/lib/entitlements/symbol-quota";

function symbols(count: number, prefix = "S"): string[] {
  return Array.from({ length: count }, (_, i) => `${prefix}${i}`);
}

beforeEach(() => {
  mocks.sovereign = false;
  mocks.planId = "saas_free";
  mocks.heldSymbols = [];
  mocks.household = { id: "hh-1", ownerId: "owner-1" };
  queryFilter.candidates = null;
});

describe("normalizeQuotaSymbols", () => {
  it("dedupes case-insensitively and drops blanks", () => {
    expect(normalizeQuotaSymbols([" aapl", "AAPL", "", "msft "])).toEqual([
      "AAPL",
      "MSFT",
    ]);
  });
});

describe("assertSymbolQuotaForNewSymbols", () => {
  it("allows reaching the Free limit inclusively", async () => {
    mocks.heldSymbols = symbols(24);
    await expect(assertSymbolQuotaForNewSymbols("u", 1)).resolves.toBe(
      undefined,
    );
  });

  it("rejects exceeding the Free limit", async () => {
    mocks.heldSymbols = symbols(25);
    await expect(assertSymbolQuotaForNewSymbols("u", 1)).rejects.toMatchObject({
      code: "QUOTA_EXCEEDED",
      quota: "max_symbols",
    });
  });

  it("is a no-op for zero new symbols and on sovereign", async () => {
    mocks.heldSymbols = symbols(30);
    await expect(assertSymbolQuotaForNewSymbols("u", 0)).resolves.toBe(
      undefined,
    );
    mocks.sovereign = true;
    await expect(assertSymbolQuotaForNewSymbols("u", 5)).resolves.toBe(
      undefined,
    );
  });

  it("uses the Solo limit of 150", async () => {
    mocks.planId = "saas_pro";
    mocks.heldSymbols = symbols(149);
    await expect(assertSymbolQuotaForNewSymbols("u", 1)).resolves.toBe(
      undefined,
    );
    await expect(assertSymbolQuotaForNewSymbols("u", 2)).rejects.toBeInstanceOf(
      EntitlementError,
    );
  });
});

describe("assertSymbolQuotaForSymbols", () => {
  it("does not charge symbols the household already holds", async () => {
    mocks.heldSymbols = symbols(25);
    await expect(assertSymbolQuotaForSymbols("u", ["s3"])).resolves.toBe(
      undefined,
    );
  });

  it("charges only the new symbols", async () => {
    mocks.heldSymbols = symbols(24);
    await expect(
      assertSymbolQuotaForSymbols("u", ["S1", "NEW1"]),
    ).resolves.toBe(undefined);
    await expect(
      assertSymbolQuotaForSymbols("u", ["NEW1", "NEW2"]),
    ).rejects.toMatchObject({ code: "QUOTA_EXCEEDED" });
  });

  it("requires a household", async () => {
    mocks.household = null;
    await expect(assertSymbolQuotaForSymbols("u", ["X"])).rejects.toMatchObject(
      { code: "QUOTA_EXCEEDED" },
    );
  });

  it("does not count cash currencies toward the Free limit", async () => {
    mocks.heldSymbols = [...symbols(25), "EUR", "CASH"];
    await expect(assertSymbolQuotaForSymbols("u", ["EUR"])).resolves.toBe(
      undefined,
    );
    await expect(
      assertSymbolQuotaForSymbols("u", ["NEW"]),
    ).rejects.toMatchObject({ code: "QUOTA_EXCEEDED", quota: "max_symbols" });
  });

  it("counts symbols already booked in this sync as used", async () => {
    mocks.heldSymbols = symbols(24);
    await expect(
      assertSymbolQuotaForSymbols("u", ["NEW"], { pendingSymbols: ["PEND"] }),
    ).rejects.toMatchObject({ code: "QUOTA_EXCEEDED" });

    mocks.heldSymbols = symbols(23);
    await expect(
      assertSymbolQuotaForSymbols("u", ["NEW"], { pendingSymbols: ["PEND"] }),
    ).resolves.toBe(undefined);
    await expect(
      assertSymbolQuotaForSymbols("u", ["PEND"], { pendingSymbols: ["PEND"] }),
    ).resolves.toBe(undefined);
  });

  it("allows Family to add many new symbols", async () => {
    mocks.planId = "saas_family";
    mocks.heldSymbols = symbols(25);
    await expect(
      assertSymbolQuotaForSymbols("u", symbols(40, "N")),
    ).resolves.toBe(undefined);
  });

  it("is a no-op in sovereign mode", async () => {
    mocks.sovereign = true;
    mocks.heldSymbols = symbols(25);
    await expect(
      assertSymbolQuotaForSymbols("u", symbols(10, "N")),
    ).resolves.toBe(undefined);
  });
});

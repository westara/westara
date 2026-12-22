import { beforeEach, describe, expect, it, vi } from "vitest";

const getApiUserId = vi.fn();
const getBridgeBarStats = vi.fn();
const resolveRequestLocale = vi.fn();

vi.mock("@/lib/auth/session", () => ({
  getApiUserId: () => getApiUserId(),
}));

vi.mock("@/lib/captain/bridge", () => ({
  getBridgeBarStats: (...args: unknown[]) => getBridgeBarStats(...args),
}));

vi.mock("@/lib/i18n/resolve-locale", () => ({
  resolveRequestLocale: () => resolveRequestLocale(),
}));

import { GET } from "@/app/api/bridge/bar-stats/route";

beforeEach(() => {
  vi.clearAllMocks();
  getApiUserId.mockResolvedValue("user-1");
  resolveRequestLocale.mockResolvedValue("de");
});

describe("GET /api/bridge/bar-stats", () => {
  it("returns 401 when the users row is missing", async () => {
    getBridgeBarStats.mockRejectedValue(new Error("PROFILE_NOT_FOUND"));
    const res = await GET();
    expect(res.status).toBe(401);
    const body = (await res.json()) as { code?: string; error?: string };
    expect(body.code).toBe("UNAUTHORIZED");
    expect(body.error).toBe("Unauthorized");
  });

  it("does not map other failures to 401", async () => {
    getBridgeBarStats.mockRejectedValue(new Error("db down"));
    await expect(GET()).rejects.toThrow("db down");
  });
});

const treasury = {
  totalAum: 100_000,
  cashValue: 10_000,
  btcValue: 40_000,
  xbtValue: 0,
  equitiesValue: 50_000,
  debtValue: 0,
  cashPct: 10,
  btcPct: 40,
  xbtPct: 0,
  equitiesPct: 50,
  cashCurrencies: ["EUR"],
  cashAsOfDate: null,
};

/** Synthetic bar-stats payload: quoted tradable day vs hero total (gold). */
function barFixture(overrides: Record<string, unknown> = {}) {
  return {
    aumLabel: "323.781,00 €",
    aumLabelCompact: "323.781 €",
    baseCurrency: "EUR",
    hasData: true,
    marketAum: 66_500,
    totalWealth: 323_781,
    totalAum: 323_781,
    dayChange: -266,
    dayChangePct: -0.4,
    btcWeightPct: 10,
    treasury,
    lastUpdated: "—",
    lastUpdatedTitle: "",
    priceRelativeLabel: null,
    needsFeedCount: 0,
    ...overrides,
  };
}

const NBSP = "\u00a0";
const MINUS = "\u2212";
const WJ = "\u2060";

describe("GET /api/bridge/bar-stats Heute % vs hero total (zhLt_FE)", () => {
  it("−266 € on 323.781 € reads −0,1 % and keeps the euro amount", async () => {
    getBridgeBarStats.mockResolvedValue(barFixture());
    const body = (await (await GET()).json()) as Record<string, unknown>;
    expect(body.dayChange).toBe(-266);
    expect(body.dayChangeLabel).toContain("266");
    expect(body.dayChangePct as number).toBeCloseTo(
      (-266 / (323_781 + 266)) * 100,
      6,
    );
    expect(body.dayChangePctLabel).toBe(`${MINUS}${WJ}0,1${NBSP}%`);
    expect(body.dayChangeDirection).toBe("down");
  });

  it("does not leak the old quoted-book denominator", async () => {
    getBridgeBarStats.mockResolvedValue(barFixture());
    const body = (await (await GET()).json()) as Record<string, unknown>;
    expect(body.dayChangePctLabel).not.toBe(`${MINUS}${WJ}0,4${NBSP}%`);
  });

  it("falls back to the quoted-book % when the gold total is not positive", async () => {
    getBridgeBarStats.mockResolvedValue(
      barFixture({ totalAum: 0, totalWealth: 0 }),
    );
    const body = (await (await GET()).json()) as Record<string, unknown>;
    expect(body.dayChangePct).toBe(-0.4);
  });

  it("shows a dash when there is no quoted day", async () => {
    getBridgeBarStats.mockResolvedValue(
      barFixture({ dayChange: null, dayChangePct: null }),
    );
    const body = (await (await GET()).json()) as Record<string, unknown>;
    expect(body.dayChange).toBeNull();
    expect(body.dayChangePct).toBeNull();
    expect(body.dayChangePctLabel).toBe("—");
  });
});

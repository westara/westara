import { beforeEach, describe, expect, it, vi } from "vitest";

import { DomainError } from "@/lib/api/domain-error-shared";

const getApiUserId = vi.fn();
const assertCanWriteCaptainData = vi.fn();
const revalidateFleetBridgeCachesForActorAndOwner = vi.fn();
const listStatementSleeves = vi.fn();
const listStatementLines = vi.fn();
const createStatementEntry = vi.fn();
const updateStatementStrategy = vi.fn();
const deleteStatementStrategy = vi.fn();
const deleteStatementStrategyMark = vi.fn();
const updateStatementFund = vi.fn();
const deleteStatementFund = vi.fn();

vi.mock("@/lib/auth/session", () => ({
  getApiUserId: () => getApiUserId(),
}));

vi.mock("@/lib/household/write-access", () => ({
  assertCanWriteCaptainData: (...args: unknown[]) =>
    assertCanWriteCaptainData(...args),
  mapHouseholdWriteError: () => null,
}));

vi.mock("@/lib/captain/fleet/invalidate-fleet-caches", () => ({
  revalidateFleetBridgeCachesForActorAndOwner: (...args: unknown[]) =>
    revalidateFleetBridgeCachesForActorAndOwner(...args),
}));

vi.mock("@/lib/captain/statements/statement-query", () => ({
  listStatementSleeves: (...args: unknown[]) => listStatementSleeves(...args),
  listStatementLines: (...args: unknown[]) => listStatementLines(...args),
}));

vi.mock("@/lib/captain/statements/statement-write", () => ({
  createStatementEntry: (...args: unknown[]) => createStatementEntry(...args),
  updateStatementStrategy: (...args: unknown[]) =>
    updateStatementStrategy(...args),
  deleteStatementStrategy: (...args: unknown[]) =>
    deleteStatementStrategy(...args),
  deleteStatementStrategyMark: (...args: unknown[]) =>
    deleteStatementStrategyMark(...args),
  updateStatementFund: (...args: unknown[]) => updateStatementFund(...args),
  deleteStatementFund: (...args: unknown[]) => deleteStatementFund(...args),
}));

vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

vi.mock("@/lib/observability/report-exception", () => ({
  reportException: vi.fn(),
}));

const VALID_UUID = "11111111-1111-4111-8111-111111111111";

describe("fleet statements API routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getApiUserId.mockResolvedValue("user-1");
    assertCanWriteCaptainData.mockResolvedValue(undefined);
    revalidateFleetBridgeCachesForActorAndOwner.mockResolvedValue(undefined);
    listStatementSleeves.mockResolvedValue([]);
    listStatementLines.mockResolvedValue([]);
  });

  it("returns 401 when unauthenticated on GET /api/fleet/statements", async () => {
    getApiUserId.mockResolvedValue(null);
    const { GET } = await import("./route");
    const res = await GET(new Request("http://localhost/api/fleet/statements"));
    expect(res.status).toBe(401);
  });

  it("returns 400 (not 500) on malformed JSON in POST /api/fleet/statements", async () => {
    const { POST } = await import("./route");
    const res = await POST(
      new Request("http://localhost/api/fleet/statements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{bad-json",
      }),
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string; code: string };
    expect(body.code).toBe("INVALID_JSON");
    expect(body.error).not.toBe("INVALID_JSON");
  });

  it("maps ALREADY_LISTED DomainError to calm 409 copy instead of raw code", async () => {
    createStatementEntry.mockRejectedValue(
      new DomainError("ALREADY_LISTED", { httpStatus: 409 }),
    );
    const { POST } = await import("./route");
    const res = await POST(
      new Request("http://localhost/api/fleet/statements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "fund",
          accountName: "Union Depot",
          isin: "DE0008491051",
          name: "UniGlobal",
          quantity: 10,
          nav: 120,
          asOf: "2026-09-30",
        }),
      }),
    );
    expect(res.status).toBe(409);
    const body = (await res.json()) as { error: string; code: string };
    expect(body.code).toBe("ALREADY_LISTED");
    expect(body.error).toContain("Activity");
  });

  it("passes replaceStrategyId through on atomic strategy-to-fund POST", async () => {
    createStatementEntry.mockResolvedValue({
      kind: "fund",
      holdingId: "h-1",
      symbol: "DE0008491051",
      accountId: VALID_UUID,
    });
    const { POST } = await import("./route");
    const res = await POST(
      new Request("http://localhost/api/fleet/statements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "fund",
          accountId: VALID_UUID,
          isin: "DE0008491051",
          name: "UniGlobal",
          quantity: 10,
          nav: 120,
          asOf: "2026-09-30",
          replaceStrategyId: VALID_UUID,
        }),
      }),
    );
    expect(res.status).toBe(201);
    expect(createStatementEntry).toHaveBeenCalledWith(
      "user-1",
      expect.objectContaining({ replaceStrategyId: VALID_UUID }),
      expect.anything(),
    );
  });

  it("rejects non-UUID id with 400 on strategy and fund routes", async () => {
    const strategyRoute = await import("./strategies/[id]/route");
    const fundRoute = await import("./funds/[id]/route");

    const sRes = await strategyRoute.DELETE(
      new Request("http://localhost/api/fleet/statements/strategies/not-uuid", {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: "not-uuid" }) },
    );
    expect(sRes.status).toBe(400);

    const fRes = await fundRoute.PATCH(
      new Request("http://localhost/api/fleet/statements/funds/not-uuid", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nav: 100, asOf: "2026-09-30" }),
      }),
      { params: Promise.resolve({ id: "not-uuid" }) },
    );
    expect(fRes.status).toBe(400);
  });

  it("deletes a single strategy report mark when ?asOf is provided", async () => {
    deleteStatementStrategyMark.mockResolvedValue({
      id: VALID_UUID,
      marks: [{ asOf: "2026-09-30", valueNative: 1000 }],
    });
    const { DELETE } = await import("./strategies/[id]/route");
    const res = await DELETE(
      new Request(
        `http://localhost/api/fleet/statements/strategies/${VALID_UUID}?asOf=2026-08-31`,
        { method: "DELETE" },
      ),
      { params: Promise.resolve({ id: VALID_UUID }) },
    );
    expect(res.status).toBe(200);
    expect(deleteStatementStrategyMark).toHaveBeenCalledWith(
      "user-1",
      VALID_UUID,
      "2026-08-31",
      expect.anything(),
    );
    expect(deleteStatementStrategy).not.toHaveBeenCalled();
  });

  it("maps LAST_REPORT_REQUIRED to calm 409 message when removing the only report", async () => {
    deleteStatementStrategyMark.mockRejectedValue(
      new DomainError("LAST_REPORT_REQUIRED", { httpStatus: 409 }),
    );
    const { DELETE } = await import("./strategies/[id]/route");
    const res = await DELETE(
      new Request(
        `http://localhost/api/fleet/statements/strategies/${VALID_UUID}?asOf=2026-09-30`,
        { method: "DELETE" },
      ),
      { params: Promise.resolve({ id: VALID_UUID }) },
    );
    expect(res.status).toBe(409);
    const body = (await res.json()) as { error: string; code: string };
    expect(body.code).toBe("LAST_REPORT_REQUIRED");
    expect(body.error).toContain("at least one report");
  });

  it("allows metadata-only PATCH on strategy without touching report value/asOf", async () => {
    updateStatementStrategy.mockResolvedValue({
      id: VALID_UUID,
      label: "UniRak Konservativ",
    });
    const { PATCH } = await import("./strategies/[id]/route");
    const res = await PATCH(
      new Request(
        `http://localhost/api/fleet/statements/strategies/${VALID_UUID}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            label: "UniRak Konservativ",
            cadence: "quarterly",
            notes: "Advisor fee 1.2%",
          }),
        },
      ),
      { params: Promise.resolve({ id: VALID_UUID }) },
    );
    expect(res.status).toBe(200);
    expect(updateStatementStrategy).toHaveBeenCalledWith(
      "user-1",
      VALID_UUID,
      expect.objectContaining({
        label: "UniRak Konservativ",
        cadence: "quarterly",
      }),
      expect.anything(),
    );
  });

  it("rejects strategy PATCH that passes value without asOf", async () => {
    const { PATCH } = await import("./strategies/[id]/route");
    const res = await PATCH(
      new Request(
        `http://localhost/api/fleet/statements/strategies/${VALID_UUID}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ value: 1200 }),
        },
      ),
      { params: Promise.resolve({ id: VALID_UUID }) },
    );
    expect(res.status).toBe(400);
    expect(updateStatementStrategy).not.toHaveBeenCalled();
  });

  it("maps REPORT_DATE_EXISTS to a calm 409 message when moving a report onto an existing date", async () => {
    updateStatementStrategy.mockRejectedValue(
      new DomainError("REPORT_DATE_EXISTS", { httpStatus: 409 }),
    );
    const { PATCH } = await import("./strategies/[id]/route");
    const res = await PATCH(
      new Request(
        `http://localhost/api/fleet/statements/strategies/${VALID_UUID}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            value: 1050,
            asOf: "2026-12-15",
            previousAsOf: "2026-12-01",
          }),
        },
      ),
      { params: Promise.resolve({ id: VALID_UUID }) },
    );
    expect(res.status).toBe(409);
    const body = (await res.json()) as { error: string; code: string };
    expect(body.code).toBe("REPORT_DATE_EXISTS");
    expect(body.error).toContain("already exists");
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

import { FxRateMissingError } from "@/lib/captain/fx/fx-shared";

const getApiUserId = vi.fn();
const createLogbookTransaction = vi.fn();
const assertSymbolQuotaForSymbols = vi.fn();

vi.mock("@/lib/auth/session", () => ({
  getApiUserId: () => getApiUserId(),
}));

vi.mock("@/lib/auth/api-response", () => ({
  unauthorizedJson: () =>
    Response.json({ error: "Unauthorized" }, { status: 401 }),
}));

vi.mock("@/lib/api/request-id-shared", () => ({
  resolveRequestId: () => "req-logbook-fx",
  createRequestId: () => "req-logbook-fx",
}));

vi.mock("@/lib/api/map-api-error", () => ({
  jsonApiError: (body: unknown, status: number) =>
    Response.json(body, { status }),
  mapApiError: () =>
    Response.json(
      { error: "Could not create transaction.", code: "INTERNAL" },
      { status: 500 },
    ),
}));

vi.mock("@/lib/captain/reports/logbook", () => ({
  getLogbookRowsPaginated: vi.fn(),
}));

vi.mock("@/lib/captain/reports/logbook-transactions", () => ({
  createLogbookTransaction: (...args: unknown[]) =>
    createLogbookTransaction(...args),
  PossibleDuplicateLogbookError: class extends Error {},
}));

vi.mock("@/lib/entitlements/symbol-quota", () => ({
  assertSymbolQuotaForSymbols: (...args: unknown[]) =>
    assertSymbolQuotaForSymbols(...args),
}));

vi.mock("@/lib/household/write-access", () => ({
  assertCanWriteCaptainData: vi.fn(async () => undefined),
  mapHouseholdWriteError: () => null,
}));

const body = {
  accountId: "11111111-1111-4111-8111-111111111111",
  symbol: "AAPL",
  transactionType: "buy",
  transactionDate: "2020-01-05",
  quantity: 1,
  price: 100,
  amountEur: 100,
  currency: "USD",
};

function post() {
  return new Request("http://localhost/api/logbook/transactions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/logbook/transactions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getApiUserId.mockResolvedValue("user-1");
    assertSymbolQuotaForSymbols.mockResolvedValue(undefined);
  });

  it("maps a missing FX rate to 422 FX_RATE_MISSING", async () => {
    createLogbookTransaction.mockRejectedValue(
      new FxRateMissingError("USD", "EUR", "2020-01-05"),
    );
    const { POST } = await import("./route");
    const res = await POST(post());
    expect(res.status).toBe(422);
    const json = (await res.json()) as { code: string; error: string };
    expect(json.code).toBe("FX_RATE_MISSING");
    expect(json.error).toBe(
      "No exchange rate is available for USD on 2020-01-05. Pick another date or enter the amount in EUR.",
    );
  });

  it("keeps other failures on the generic mapper", async () => {
    createLogbookTransaction.mockRejectedValue(new Error("boom"));
    const { POST } = await import("./route");
    const res = await POST(post());
    expect(res.status).toBe(500);
  });
});

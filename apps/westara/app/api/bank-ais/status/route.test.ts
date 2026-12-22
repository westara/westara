import { beforeEach, describe, expect, it, vi } from "vitest";

const getApiUserId = vi.hoisted(() => vi.fn());
const loadBankAisPlatformStatus = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));

vi.mock("@/lib/auth/session", () => ({
  getApiUserId: () => getApiUserId(),
}));

vi.mock("@/lib/captain/bank-ais/bank-ais-service", () => ({
  loadBankAisPlatformStatus: (...args: unknown[]) =>
    loadBankAisPlatformStatus(...args),
}));

vi.mock("@/lib/logger", () => ({
  logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}));

import { GET } from "./route";

describe("GET /api/bank-ais/status", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getApiUserId.mockResolvedValue("user_1");
  });

  it("maps unknown exceptions to a fixed public fallback (no sentinel text)", async () => {
    loadBankAisPlatformStatus.mockRejectedValue(
      new Error("internal-detail-sentinel"),
    );

    const res = await GET(
      new Request("https://app.example.test/api/bank-ais/status"),
    );

    expect(res.status).toBe(500);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.code).toBe("STATUS_UNAVAILABLE");
    expect(String(body.error)).toMatch(/CSV or CAMT/i);
    expect(JSON.stringify(body)).not.toContain("internal-detail-sentinel");
  });

  it("keeps BANKSapi 402 as safe 503 VENDOR_PAYMENT_REQUIRED", async () => {
    loadBankAisPlatformStatus.mockRejectedValue(new Error("BANKSAPI_HTTP_402"));

    const res = await GET(
      new Request("https://app.example.test/api/bank-ais/status"),
    );

    expect(res.status).toBe(503);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ code: "VENDOR_PAYMENT_REQUIRED" });
    expect(String(body.error)).toMatch(/CSV or CAMT/i);
    expect(JSON.stringify(body)).not.toContain("BANKSAPI_HTTP_402");
  });
});

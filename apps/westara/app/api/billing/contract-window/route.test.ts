import { beforeEach, describe, expect, it, vi } from "vitest";

const getApiUserId = vi.hoisted(() => vi.fn());
const resolveContractWindowForUser = vi.hoisted(() => vi.fn());
const reportWarning = vi.hoisted(() => vi.fn());

vi.mock("@/lib/auth/session", () => ({
  getApiUserId: () => getApiUserId(),
}));
vi.mock("@/lib/billing/contract-window", () => ({
  resolveContractWindowForUser: (...args: unknown[]) =>
    resolveContractWindowForUser(...args),
}));
vi.mock("@/lib/observability/report-exception", () => ({
  reportWarning: (...args: unknown[]) => reportWarning(...args),
}));
vi.mock("@/lib/logger", () => ({
  logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}));

import { GET } from "@/app/api/billing/contract-window/route";

describe("GET /api/billing/contract-window", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 without a session", async () => {
    getApiUserId.mockResolvedValue(null);
    const res = await GET();
    expect(res.status).toBe(401);
    expect(resolveContractWindowForUser).not.toHaveBeenCalled();
  });

  it("returns the window on success", async () => {
    getApiUserId.mockResolvedValue("u1");
    resolveContractWindowForUser.mockResolvedValue({ status: "within" });
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      window: { status: "within" },
    });
  });

  it("maps a read failure to 503 with hint copy, not a raw 500", async () => {
    getApiUserId.mockResolvedValue("u1");
    resolveContractWindowForUser.mockRejectedValue(new Error("db down"));
    const res = await GET();
    expect(res.status).toBe(503);
    const json = (await res.json()) as { error: string; code: string };
    expect(json.code).toBe("CONTRACT_WINDOW_UNAVAILABLE");
    expect(json.error).toMatch(/withdrawal window/i);
    expect(json.error).not.toContain("db down");
    expect(reportWarning).toHaveBeenCalledWith(
      "billing.contract_window_unavailable",
      expect.objectContaining({ userId: "u1" }),
    );
  });
});

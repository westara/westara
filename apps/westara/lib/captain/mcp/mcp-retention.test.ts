import { beforeEach, describe, expect, it, vi } from "vitest";

const order: string[] = [];
const reportException = vi.fn();
const loggerError = vi.fn();
const limiter = vi.fn();

vi.mock("server-only", () => ({}));

vi.mock("@/lib/captain/mcp/mcp-discovery-limiter-retention", () => ({
  purgeMcpDiscoveryLimiterRows: () => limiter(),
}));

vi.mock("@/lib/logger", () => ({
  logger: {
    error: (...args: unknown[]) => loggerError(...args),
    info: vi.fn(),
  },
}));

vi.mock("@/lib/observability/report-exception", () => ({
  reportException: (...args: unknown[]) => reportException(...args),
}));

vi.mock("@/lib/db", () => ({
  withServiceDb: async (fn: (db: unknown) => Promise<unknown>) => {
    order.push("audit-tokens");
    return fn({
      delete: () => ({
        where: () => ({
          returning: async () => [{ id: 1 }],
        }),
      }),
    });
  },
}));

describe("purgeMcpRetention", () => {
  beforeEach(() => {
    order.length = 0;
    reportException.mockReset();
    loggerError.mockReset();
    limiter.mockReset();
  });

  it("returns limiterDeleted after the audit and token deletes", async () => {
    limiter.mockResolvedValue({ deleted: 12, capped: false });
    const { purgeMcpRetention } = await import("./mcp-retention");
    await expect(purgeMcpRetention()).resolves.toEqual({
      auditDeleted: 1,
      tokensDeleted: 1,
      limiterDeleted: 12,
      limiterCapped: false,
    });
    expect(order).toEqual(["audit-tokens"]);
    expect(reportException).not.toHaveBeenCalled();
  });

  it("passes limiterCapped through when the purge stops early", async () => {
    limiter.mockResolvedValue({ deleted: 1000, capped: true });
    const { purgeMcpRetention } = await import("./mcp-retention");
    await expect(purgeMcpRetention()).resolves.toEqual({
      auditDeleted: 1,
      tokensDeleted: 1,
      limiterDeleted: 1000,
      limiterCapped: true,
    });
  });

  it("keeps the audit and token counts when the limiter purge fails", async () => {
    limiter.mockRejectedValue(new Error("limiter down"));
    const { purgeMcpRetention } = await import("./mcp-retention");
    await expect(purgeMcpRetention()).resolves.toEqual({
      auditDeleted: 1,
      tokensDeleted: 1,
      limiterDeleted: 0,
      limiterCapped: false,
      limiterError: "limiter down",
    });
    expect(order).toEqual(["audit-tokens"]);
    expect(loggerError).toHaveBeenCalledWith(
      "mcp.discovery_limiter_purge_failed",
      { error: "limiter down" },
    );
    expect(reportException).toHaveBeenCalledTimes(1);
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

const state = {
  mode: "short" as "short" | "empty" | "max",
  selects: 0,
  deletes: 0,
  limits: [] as number[],
  lastLen: 0,
};

vi.mock("server-only", () => ({}));

vi.mock("@/lib/db", () => ({
  withOwnerDb: async (fn: (db: unknown) => Promise<unknown>) =>
    fn({
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async (n: number) => {
              state.selects += 1;
              state.limits.push(n);
              if (state.mode === "empty") {
                state.lastLen = 0;
                return [];
              }
              const len = state.mode === "short" && state.selects >= 3 ? 4 : n;
              state.lastLen = len;
              return Array.from({ length: len }, (_, index) => ({
                id: state.selects * 10_000 + index,
              }));
            },
          }),
        }),
      }),
      delete: () => ({
        where: () => ({
          returning: async () => {
            state.deletes += 1;
            return Array.from({ length: state.lastLen }, () => ({ id: 1 }));
          },
        }),
      }),
    }),
}));

describe("purgeMcpDiscoveryLimiterRows", () => {
  beforeEach(() => {
    state.mode = "short";
    state.selects = 0;
    state.deletes = 0;
    state.limits = [];
    state.lastLen = 0;
  });

  it("deletes in batches until a short batch", async () => {
    const { MCP_DISCOVERY_PURGE_BATCH } = await import(
      "./mcp-discovery-limiter-retention-shared"
    );
    const { purgeMcpDiscoveryLimiterRows } = await import(
      "./mcp-discovery-limiter-retention"
    );
    const now = new Date("2026-06-15T12:00:00.000Z");
    const result = await purgeMcpDiscoveryLimiterRows(now);

    expect(result).toEqual({
      deleted: MCP_DISCOVERY_PURGE_BATCH * 2 + 4,
      capped: false,
    });
    expect(state.selects).toBe(3);
    expect(state.deletes).toBe(3);
    expect(state.limits).toEqual([
      MCP_DISCOVERY_PURGE_BATCH,
      MCP_DISCOVERY_PURGE_BATCH,
      MCP_DISCOVERY_PURGE_BATCH,
    ]);
  });

  it("stops at the max batch count and reports capped", async () => {
    state.mode = "max";
    const { MCP_DISCOVERY_PURGE_BATCH, MCP_DISCOVERY_PURGE_MAX_BATCHES } =
      await import("./mcp-discovery-limiter-retention-shared");
    const { purgeMcpDiscoveryLimiterRows } = await import(
      "./mcp-discovery-limiter-retention"
    );
    const result = await purgeMcpDiscoveryLimiterRows();
    expect(state.selects).toBe(MCP_DISCOVERY_PURGE_MAX_BATCHES);
    expect(state.deletes).toBe(MCP_DISCOVERY_PURGE_MAX_BATCHES);
    expect(result).toEqual({
      deleted: MCP_DISCOVERY_PURGE_BATCH * MCP_DISCOVERY_PURGE_MAX_BATCHES,
      capped: true,
    });
  });

  it("deletes nothing when no rows match, including a second run", async () => {
    state.mode = "empty";
    const { purgeMcpDiscoveryLimiterRows } = await import(
      "./mcp-discovery-limiter-retention"
    );
    await expect(purgeMcpDiscoveryLimiterRows()).resolves.toEqual({
      deleted: 0,
      capped: false,
    });
    await expect(purgeMcpDiscoveryLimiterRows()).resolves.toEqual({
      deleted: 0,
      capped: false,
    });
    expect(state.selects).toBe(2);
    expect(state.deletes).toBe(0);
  });

  it("stops when the time budget is spent and reports capped", async () => {
    state.mode = "max";
    const { MCP_DISCOVERY_PURGE_BATCH } = await import(
      "./mcp-discovery-limiter-retention-shared"
    );
    const { MCP_DISCOVERY_PURGE_TIME_BUDGET_MS, purgeMcpDiscoveryLimiterRows } =
      await import("./mcp-discovery-limiter-retention");
    let ticks = 0;
    const clock = () => {
      ticks += 1;
      return ticks >= 3 ? MCP_DISCOVERY_PURGE_TIME_BUDGET_MS : 0;
    };
    const result = await purgeMcpDiscoveryLimiterRows(new Date(), clock);
    expect(result).toEqual({
      deleted: MCP_DISCOVERY_PURGE_BATCH,
      capped: true,
    });
    expect(state.selects).toBe(1);
    expect(state.deletes).toBe(1);
  });
});

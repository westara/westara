import { describe, expect, it } from "vitest";

import { mcpDiscoveryLimiterCutoff } from "@/lib/captain/mcp/mcp-discovery-limiter-retention-shared";

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = new Date("2026-06-15T12:00:00.000Z");

describe("mcp discovery limiter cutoff", () => {
  it("cuts off exactly seven days before now", () => {
    expect(mcpDiscoveryLimiterCutoff(NOW).toISOString()).toBe(
      new Date(NOW.getTime() - 7 * DAY_MS).toISOString(),
    );
  });
});

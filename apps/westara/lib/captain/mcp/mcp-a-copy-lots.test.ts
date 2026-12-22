import { vi } from "vitest";

vi.mock("server-only", () => ({}));

import { describe, expect, it } from "vitest";

import { mcpOpeningLotBuyPrice } from "@/lib/captain/mcp/mcp-holding-lots-shared";
import {
  captureMcpMoneyAsOf,
  isMcpMoneyClockTool,
  MCP_MONEY_CLOCK_TOOLS,
  MCP_UNAFFECTED_A_TOOLS,
} from "@/lib/captain/mcp/mcp-money-shared";
import { MCP_TOOL_DESCRIPTORS } from "@/lib/captain/mcp/mcp-tool-registry";

describe("MCP A opening-lot buyPrice + clock allowlist", () => {
  it("derives per-unit buyPrice from unit cost when price was null", () => {
    expect(
      mcpOpeningLotBuyPrice({
        buyPrice: null,
        quantity: 10,
        fees: 5,
        unitCost: 12.5,
      }),
    ).toBe(12);
    expect(
      mcpOpeningLotBuyPrice({
        buyPrice: 9.5,
        quantity: 10,
        fees: 5,
        unitCost: 12.5,
      }),
    ).toBe(9.5);
  });

  it("stamps exactly fourteen money tools and leaves three unaffected", () => {
    expect(MCP_MONEY_CLOCK_TOOLS).toHaveLength(14);
    expect(MCP_UNAFFECTED_A_TOOLS).toEqual([
      "list_budget_rules",
      "list_contracts",
      "list_household_members",
    ]);
    expect(MCP_TOOL_DESCRIPTORS).toHaveLength(17);
    for (const name of MCP_MONEY_CLOCK_TOOLS) {
      expect(isMcpMoneyClockTool(name)).toBe(true);
      const desc = MCP_TOOL_DESCRIPTORS.find((tool) => tool.name === name);
      expect(desc?.description).toContain("result._meta.westaraMoney");
    }
    for (const name of MCP_UNAFFECTED_A_TOOLS) {
      const desc = MCP_TOOL_DESCRIPTORS.find((tool) => tool.name === name);
      expect(desc?.description).not.toContain("westaraMoney");
    }
    const asOf = captureMcpMoneyAsOf(new Date("2026-11-06T18:15:00.123Z"));
    expect(asOf).toBe("2026-11-06T18:15:00.123Z");
  });
});

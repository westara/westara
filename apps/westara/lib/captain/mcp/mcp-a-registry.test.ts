import { vi } from "vitest";

vi.mock("server-only", () => ({}));

import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";
import { moneyToolResultOmittingBusinessClock } from "@/lib/captain/mcp/mcp-money-shared";
import { MCP_TOOL_DESCRIPTORS } from "@/lib/captain/mcp/mcp-tool-registry";

const appRoot = path.resolve(__dirname);

describe("MCP A unaffected tool freeze", () => {
  it("keeps contracts and household_members free of clock / cursor fields", () => {
    for (const name of ["list_contracts", "list_household_members"] as const) {
      const tool = MCP_TOOL_DESCRIPTORS.find((entry) => entry.name === name);
      expect(tool).toBeTruthy();
      expect(JSON.stringify(tool)).not.toContain("westaraMoney");
      expect(JSON.stringify(tool)).not.toContain('"after"');
      expect(tool?.inputSchema).toEqual({ type: "object", properties: {} });
    }
  });

  it("keeps Card B after-cursor off tools other than rules and transactions", () => {
    for (const tool of MCP_TOOL_DESCRIPTORS) {
      if (
        tool.name === "list_transactions" ||
        tool.name === "list_budget_rules"
      ) {
        expect(JSON.stringify(tool.inputSchema)).toContain('"after"');
        continue;
      }
      expect(JSON.stringify(tool.inputSchema)).not.toContain('"after"');
    }
  });

  it("keeps household_members handler free of Card B after-cursor", () => {
    const body = readFileSync(
      path.join(appRoot, "mcp-roadmap-tools.ts"),
      "utf8",
    );
    expect(body).not.toMatch(/\bafter\b.*cursor/i);
  });
});

describe("MCP A clock stays off the business payload", () => {
  it("omits latestBookingDate from budget/spending content JSON", () => {
    const budget = {
      year: 2026,
      month: 1,
      totals: { planned: 100, actual: 80, variance: -20 },
      byCategory: [],
      rowCount: 0,
      note: "test",
      latestBookingDate: "2026-01-15" as string | null,
    };
    const spending = {
      year: 2026,
      month: null,
      group: "category",
      buckets: [],
      totalAmount: 0,
      truncated: false,
      total: 0,
      note: "test",
      latestBookingDate: "2026-02-01" as string | null,
      period: {
        startInclusive: "2026-01-01T00:00:00.000Z",
        endExclusive: "2026-02-01T00:00:00.000Z",
      },
    };
    const asOf = "2026-11-09T12:00:00.000Z";
    for (const [label, payload, expectedDate] of [
      ["budget", budget, "2026-01-15"],
      ["spending", spending, "2026-02-01"],
    ] as const) {
      const result = moneyToolResultOmittingBusinessClock(payload, asOf);
      const text = result.content?.[0];
      expect(text?.type).toBe("text");
      if (text?.type !== "text") throw new Error("expected text content");
      const content = JSON.parse(text.text) as Record<string, unknown>;
      expect(content, label).not.toHaveProperty("latestBookingDate");
      if (label === "spending") {
        expect(content).toHaveProperty("period");
      }
      expect(result._meta?.westaraMoney).toEqual({
        asOf,
        latestBookingDate: expectedDate,
        dateTimezone: "Europe/Berlin",
      });
    }
  });
});

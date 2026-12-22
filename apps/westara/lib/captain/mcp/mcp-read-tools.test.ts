import { beforeEach, describe, expect, it, vi } from "vitest";

import { MCP_ART9_NOTE } from "@/lib/captain/mcp/mcp-art9-mask-shared";
import { mcpListBudgetRules } from "@/lib/captain/mcp/mcp-read-tools";
import {
  MCP_SCOPE_ORDER,
  MCP_TOOL_ROW_CAP,
  mcpClientLabel,
  mcpScopeIndex,
  mcpSummaryPeriod,
} from "@/lib/captain/mcp/mcp-shared";

type RuleRow = {
  id: string;
  category: string;
  flow: string;
  payeeContains: string;
  displayPayee: string | null;
  amountMin: number | null;
  amountMax: number | null;
};

const { ruleRows } = vi.hoisted(() => {
  const ruleRows: RuleRow[] = [];
  return { ruleRows };
});

vi.mock("@/lib/household/ledger-scope", () => ({
  resolveHouseholdLedgerScope: vi.fn(async () => ({
    actorUserId: "user-1",
    filterUserIds: ["user-1"],
    householdId: "hh-1",
    role: "owner",
    filter: { kind: "me" },
  })),
  withHouseholdLedgerDb: async (
    _scope: unknown,
    fn: (db: {
      select: () => {
        from: () => {
          where: () => {
            orderBy: () => {
              limit: (batchSize: number) => {
                offset: (offset: number) => Promise<RuleRow[]>;
              };
            };
          };
        };
      };
    }) => Promise<unknown>,
  ) =>
    fn({
      select: () => ({
        from: () => ({
          where: () => ({
            orderBy: () => ({
              limit: (batchSize: number) => ({
                offset: (offset: number) =>
                  Promise.resolve(ruleRows.slice(offset, offset + batchSize)),
              }),
            }),
          }),
        }),
      }),
    }),
}));

function rule(id: string, payeeContains = "REWE"): RuleRow {
  return {
    id,
    category: "Groceries",
    flow: "expense",
    payeeContains,
    displayPayee: null,
    amountMin: null,
    amountMax: null,
  };
}

const rulesContext = {
  userId: "user-1",
  personFilter: { kind: "me" as const },
  includeArt9: false,
};

/**
 * The summary period is bounded by an exclusive upper bound (the first day of
 * the next period). December rolls into January of the next year — a bug that
 * silently drops the whole of December.
 */
describe("mcp summary period bounds", () => {
  it("bounds a normal month exclusively", () => {
    expect(mcpSummaryPeriod(2026, 10)).toEqual({
      from: "2026-10-01",
      to: "2026-11-01",
    });
  });

  it("rolls December into the next year", () => {
    expect(mcpSummaryPeriod(2026, 12)).toEqual({
      from: "2026-12-01",
      to: "2027-01-01",
    });
  });

  it("bounds the whole year", () => {
    expect(mcpSummaryPeriod(2026, null)).toEqual({
      from: "2026-01-01",
      to: "2027-01-01",
    });
  });

  it("keeps January inside its own year", () => {
    expect(mcpSummaryPeriod(2027, 1)).toEqual({
      from: "2027-01-01",
      to: "2027-02-01",
    });
  });
});

describe("mcp scope order", () => {
  it("gives every scope a stable index", () => {
    for (const [index, scope] of MCP_SCOPE_ORDER.entries()) {
      expect(mcpScopeIndex(scope)).toBe(index);
    }
  });

  it("returns -1 for an unknown scope", () => {
    expect(mcpScopeIndex("budget.unknown.read")).toBe(-1);
  });
});

describe("mcp client label", () => {
  it("names the known connectors", () => {
    expect(mcpClientLabel("grok-bot")).toBe("Grok Bot");
    expect(mcpClientLabel("Grok")).toBe("Grok");
    expect(
      mcpClientLabel("https://claude.ai/oauth/mcp-oauth-client-metadata"),
    ).toBe("Claude · claude.ai");
    expect(mcpClientLabel("https://chatgpt.com/oauth/client.json")).toBe(
      "ChatGPT · chatgpt.com",
    );
    expect(mcpClientLabel("cursor")).toBe("Cursor");
  });

  it("title-cases an unknown id", () => {
    expect(mcpClientLabel("my-tool")).toBe("My Tool");
    expect(mcpClientLabel("")).toBe("");
  });
});

describe("list_budget_rules cap", () => {
  beforeEach(() => {
    ruleRows.length = 0;
  });

  it("reports truncated and the real shown total when the cap cuts the list", async () => {
    for (let index = 0; index < MCP_TOOL_ROW_CAP; index += 1) {
      ruleRows.push(rule(`rule-${index}`));
    }
    ruleRows.push(rule("masked", "GEW Beitrag"));
    ruleRows.push(rule("past-cap", "Aldi"));

    const page = await mcpListBudgetRules(rulesContext);

    expect(page.truncated).toBe(true);
    expect(page.rules).toHaveLength(MCP_TOOL_ROW_CAP);
    expect(page.total).toBe(MCP_TOOL_ROW_CAP + 1);
    expect(page.note).toBe(MCP_ART9_NOTE);
    expect(page.rules.map((row) => row.id)).not.toContain("past-cap");
    expect(page.rules.map((row) => row.id)).not.toContain("masked");
    expect(JSON.stringify(page)).not.toMatch(/GEW/);
  });

  it("leaves truncated false when only a masked rule sits past the cap", async () => {
    for (let index = 0; index < MCP_TOOL_ROW_CAP; index += 1) {
      ruleRows.push(rule(`rule-${index}`));
    }
    ruleRows.push(rule("masked", "GEW Beitrag"));

    const page = await mcpListBudgetRules(rulesContext);

    expect(page.truncated).toBe(false);
    expect(page.total).toBe(MCP_TOOL_ROW_CAP);
    expect(page.rules).toHaveLength(MCP_TOOL_ROW_CAP);
    expect(JSON.stringify(page)).not.toMatch(/GEW/);
  });

  it("counts a short list in full", async () => {
    ruleRows.push(rule("rewe"), rule("aldi", "Aldi"));

    const page = await mcpListBudgetRules(rulesContext);

    expect(page).toMatchObject({
      truncated: false,
      total: 2,
      note: MCP_ART9_NOTE,
    });
    expect(page.rules.map((row) => row.id)).toEqual(["rewe", "aldi"]);
  });
});

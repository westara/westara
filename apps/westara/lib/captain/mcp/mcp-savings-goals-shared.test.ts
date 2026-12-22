import { describe, expect, it } from "vitest";

import type { McpHouseholdBookingScope } from "@/lib/captain/mcp/mcp-data-filters";
import {
  MCP_SAVINGS_GOAL_MASKED_NAME,
  type McpSavingsGoalPotSource,
  type McpSavingsGoalSource,
  projectMcpSavingsGoals,
} from "@/lib/captain/mcp/mcp-savings-goals-shared";
import { MCP_TOOL_ROW_CAP } from "@/lib/captain/mcp/mcp-shared";
import mcpDe from "@/lib/i18n/namespace-snippets/mcp-de.json";
import mcpEn from "@/lib/i18n/namespace-snippets/mcp-en.json";

const scope: McpHouseholdBookingScope = {
  actorUserId: "ada",
  householdId: "house",
  memberUserIds: ["ada", "ben"],
};

const TODAY = "2026-05-02";

function pot(
  overrides: Partial<McpSavingsGoalPotSource> = {},
): McpSavingsGoalPotSource {
  return {
    id: "pot",
    userId: "ada",
    householdId: "house",
    attribution: "mine",
    balance: 3900,
    ...overrides,
  };
}

function goal(
  overrides: Partial<McpSavingsGoalSource> = {},
): McpSavingsGoalSource {
  return {
    id: "goal",
    userId: "ada",
    name: "Holiday",
    targetAmount: 6000,
    currency: "EUR",
    targetDate: "2026-11-02",
    pots: [pot()],
    ...overrides,
  };
}

function page(goals: readonly McpSavingsGoalSource[], unmaskOwn = false) {
  return projectMcpSavingsGoals({
    scope,
    goals,
    homeCurrency: "EUR",
    today: TODAY,
    unmaskOwn,
    limit: 20,
  });
}

describe("list_savings_goals projection", () => {
  it("returns the ring amount and the monthly pace the Sparziele page uses", () => {
    const result = page([goal()]);
    expect(result.goals).toEqual([
      {
        id: "goal",
        name: "Holiday",
        targetAmount: 6000,
        currentAmount: 3900,
        currency: "EUR",
        targetDate: "2026-11-02",
        monthlyContribution: 350,
        status: "on_track",
        balanceIncomplete: false,
      },
    ]);
    expect(result.truncated).toBe(false);
    expect(result.total).toBe(1);
    expect(JSON.stringify(result)).not.toContain("pot");
  });

  it("sums several own pots and rounds cents", () => {
    const result = page([
      goal({
        pots: [
          pot({ id: "a", balance: 1000.126 }),
          pot({ id: "b", balance: 500.004 }),
        ],
      }),
    ]);
    expect(result.goals[0]?.currentAmount).toBe(1500.13);
  });

  it("drops a goal that links another member's private pot", () => {
    const result = page([
      goal({ id: "own" }),
      goal({
        id: "partner",
        name: "Ben private",
        pots: [pot({ id: "ben", userId: "ben", attribution: "partner" })],
      }),
      goal({
        id: "mixed",
        name: "Shared with a private pot",
        pots: [
          pot({ id: "mine", balance: 1000 }),
          pot({
            id: "hidden",
            userId: "ben",
            attribution: "mine",
            balance: 9000,
          }),
        ],
      }),
    ]);
    expect(result.goals.map((row) => row.id)).toEqual(["own"]);
    expect(JSON.stringify(result)).not.toContain("9000");
    expect(JSON.stringify(result)).not.toContain("Ben private");
  });

  it("keeps a joint pot and a joint name stays masked", () => {
    const result = page(
      [
        goal({
          id: "joint",
          name: "Krankenkasse",
          pots: [
            pot({
              id: "shared",
              userId: "ben",
              attribution: "joint",
              balance: 1000,
            }),
          ],
        }),
      ],
      true,
    );
    expect(result.goals[0]).toMatchObject({
      id: "joint",
      name: MCP_SAVINGS_GOAL_MASKED_NAME,
      currentAmount: 1000,
      monthlyContribution: 834,
    });
  });

  it("shows an unfinished goal only to the captain who made it", () => {
    const result = page([
      goal({ id: "empty", pots: [], targetDate: null }),
      goal({ id: "theirs", userId: "ben", pots: [], name: "Ben empty" }),
    ]);
    expect(result.goals).toEqual([
      {
        id: "empty",
        name: "Holiday",
        targetAmount: 6000,
        currentAmount: 0,
        currency: "EUR",
        targetDate: null,
        monthlyContribution: null,
        status: "on_track",
        balanceIncomplete: false,
      },
    ]);
  });

  it("masks an Art. 9 name and still returns the amounts", () => {
    const hidden = page([goal({ name: "Krankenkasse" })]);
    expect(hidden.goals[0]?.name).toBe(MCP_SAVINGS_GOAL_MASKED_NAME);
    expect(hidden.goals[0]?.targetAmount).toBe(6000);
    expect(hidden.goals[0]?.monthlyContribution).toBe(350);

    const shown = page([goal({ name: "Krankenkasse" })], true);
    expect(shown.goals[0]?.name).toBe("Krankenkasse");
  });

  it("redacts an IBAN-like token in the name", () => {
    const result = page([goal({ name: "DE89370400440532013000 holiday" })]);
    expect(result.goals[0]?.name).not.toContain("DE89");
    expect(result.goals[0]?.name.toLowerCase()).toContain("holiday");
  });

  it("does not invent a pace when the balance is not the full ring", () => {
    const mismatch = page([
      goal({ currency: "CHF", pots: [pot({ balance: 10 })] }),
    ]);
    expect(mismatch.goals[0]).toMatchObject({
      currency: "CHF",
      currentAmount: 0,
      monthlyContribution: null,
      balanceIncomplete: true,
    });

    const missing = page([goal({ pots: [pot({ balance: null })] })]);
    expect(missing.goals[0]).toMatchObject({
      currentAmount: 0,
      monthlyContribution: null,
      balanceIncomplete: true,
    });
  });

  it("drops a goal when a linked account is not in the books", () => {
    const result = page([goal({ pots: [pot(), null] })]);
    expect(result.goals).toEqual([]);
    expect(result.total).toBe(0);
  });

  it("leaves the monthly amount empty when the date cannot carry a pace", () => {
    const reached = page([
      goal({ pots: [pot({ balance: 6000 })], targetDate: "2020-01-01" }),
    ]);
    expect(reached.goals[0]).toMatchObject({
      status: "reached",
      monthlyContribution: null,
      currentAmount: 6000,
    });

    const passed = page([goal({ targetDate: "2026-01-01" })]);
    expect(passed.goals[0]).toMatchObject({
      status: "date_passed",
      monthlyContribution: null,
    });

    const soon = page([goal({ targetDate: "2026-05-20" })]);
    expect(soon.goals[0]).toMatchObject({
      status: "on_track",
      monthlyContribution: null,
    });
  });

  it("caps the list and counts the goals it did not return", () => {
    const goals = Array.from({ length: MCP_TOOL_ROW_CAP + 1 }, (_, index) =>
      goal({ id: `goal-${index}`, pots: [pot({ id: `pot-${index}` })] }),
    );
    const result = projectMcpSavingsGoals({
      scope,
      goals,
      homeCurrency: "EUR",
      today: TODAY,
      unmaskOwn: false,
      limit: MCP_TOOL_ROW_CAP,
    });
    expect(result.truncated).toBe(true);
    expect(result.goals).toHaveLength(MCP_TOOL_ROW_CAP);
    expect(result.total).toBe(MCP_TOOL_ROW_CAP + 1);
    expect(result.goals.at(-1)?.id).toBe(`goal-${MCP_TOOL_ROW_CAP - 1}`);
  });
});

describe("savings goal consent copy", () => {
  it("appends the scope so earlier hint indexes stay put", () => {
    expect(mcpDe.mcp.scopeHints["6"]).toBe("Name, Kategorie, Wert und Besitz.");
    expect(mcpDe.mcp.scopeHints["7"]).toBe("Name, Ziel, Stand und Zieldatum.");
    expect(mcpEn.mcp.scopeHints["7"]).toBe(
      "Name, target, amount saved and target date.",
    );
    expect(mcpDe.mcp.scopeSavingsGoals).toBe("Sparziele");
    expect(mcpEn.mcp.scopeSavingsGoals).toBe("Savings goals");
  });
});

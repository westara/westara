import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import {
  mcpBookingDateClause,
  mcpBookingNewestFirstOrder,
  mcpHouseholdAccountVisible,
  mcpVisibleBookingClause,
  selectMcpHouseholdBookings,
} from "@/lib/captain/mcp/mcp-data-filters";

const dialect = new PgDialect();

const scope = {
  actorUserId: "marco",
  householdId: "hh-alpha",
  memberUserIds: ["marco", "ada"],
};

const accounts = [
  {
    id: "marco-giro",
    userId: "marco",
    householdId: "hh-alpha",
    attribution: "mine",
    connectionStatus: "connected",
  },
  {
    id: "ada-linked",
    userId: "ada",
    householdId: "hh-alpha",
    attribution: "unassigned",
    connectionStatus: "connected",
  },
  {
    id: "ada-joint",
    userId: "ada",
    householdId: "hh-alpha",
    attribution: "joint",
    connectionStatus: "manual",
  },
  {
    id: "ada-shared",
    userId: "ada",
    householdId: "hh-alpha",
    attribution: "joint",
    connectionStatus: "connected",
  },
  {
    id: "ada-private-linked",
    userId: "ada",
    householdId: "hh-alpha",
    attribution: "mine",
    connectionStatus: "connected",
  },
  {
    id: "ada-cash",
    userId: "ada",
    householdId: "hh-alpha",
    attribution: "mine",
    connectionStatus: "manual",
  },
  {
    id: "ada-private",
    userId: "ada",
    householdId: "hh-alpha",
    attribution: "partner",
  },
  {
    id: "marco-partner",
    userId: "marco",
    householdId: "hh-alpha",
    attribution: "partner",
  },
];

function row(
  id: string,
  date: string,
  userId: string,
  accountId: string | null,
) {
  return {
    id,
    date,
    createdAt: `${date}T08:00:00.000Z`,
    userId,
    accountId,
  };
}

describe("list_transactions household window", () => {
  it.each([
    ["own", "marco", "marco-giro", true],
    ["joint", "ada", "ada-joint", true],
    ["shared", "ada", "ada-shared", true],
    ["other's private", "ada", "ada-private-linked", false],
    ["other's unassigned", "ada", "ada-linked", false],
  ] as const)(
    "%s account follows the household visibility rule",
    (label, userId, accountId, visible) => {
      const page = selectMcpHouseholdBookings(
        [row(label, "2026-10-21", userId, accountId)],
        accounts,
        scope,
      );
      expect(page.map((booking) => booking.id)).toEqual(visible ? [label] : []);
    },
  );

  it("returns newest own and joint bookings through 22.10", () => {
    const page = selectMcpHouseholdBookings(
      [
        row("old", "2026-10-02", "marco", "marco-giro"),
        row("newest", "2026-10-21", "ada", "ada-linked"),
        row("joint", "2026-10-20", "ada", "ada-joint"),
        row("before", "2026-09-21", "marco", "marco-giro"),
        row("after", "2026-10-23", "ada", "ada-linked"),
        row("start", "2026-09-22", "ada", "ada-linked"),
        row("end", "2026-10-22", "ada", "ada-joint"),
        row("private", "2026-10-21", "ada", "ada-private"),
        row("ada-cash", "2026-10-17", "ada", "ada-cash"),
        row("labeled", "2026-10-19", "marco", "marco-partner"),
        row("manual", "2026-10-11", "marco", null),
        row("ada-manual", "2026-10-12", "ada", null),
      ],
      accounts,
      scope,
      { from: "2026-09-22", to: "2026-10-22" },
    );

    expect(page.map((booking) => booking.id)).toEqual([
      "end",
      "joint",
      "labeled",
      "manual",
      "old",
    ]);
    expect(page[0]?.date).toBe("2026-10-22");
    expect(page.at(-1)?.id).toBe("old");
  });

  it("breaks ties by insert time and id, newest first", () => {
    const page = selectMcpHouseholdBookings(
      [
        {
          id: "a",
          date: "2026-10-21",
          createdAt: "2026-10-21T01:00:00.000Z",
          userId: "marco",
          accountId: "marco-giro",
        },
        {
          id: "c",
          date: "2026-10-21",
          createdAt: "2026-10-21T09:00:00.000Z",
          userId: "ada",
          accountId: "ada-shared",
        },
        {
          id: "b",
          date: "2026-10-21",
          createdAt: "2026-10-21T09:00:00.000Z",
          userId: "ada",
          accountId: "ada-joint",
        },
      ],
      accounts,
      scope,
      { from: "2026-09-22", to: "2026-10-22" },
    );
    expect(page.map((booking) => booking.id)).toEqual(["c", "b", "a"]);
  });

  it("keeps the date filter inclusive and reads budget_transactions", () => {
    const dates = mcpBookingDateClause("2026-09-22", "2026-10-22");
    if (!dates) throw new Error("date clause missing");
    const compiled = dialect.sqlToQuery(dates);
    expect(compiled.sql).toContain('"budget_transactions"."date" >=');
    expect(compiled.sql).toContain('"budget_transactions"."date" <=');
    expect(compiled.sql).not.toMatch(/"date" <(?!=)/);
    expect(compiled.params).toEqual(["2026-09-22", "2026-10-22"]);

    const bookings = dialect.sqlToQuery(mcpVisibleBookingClause(scope));
    expect(bookings.sql).toContain('"budget_transactions"');
    expect(bookings.sql).toContain('FROM "accounts"');
    expect(bookings.sql).not.toMatch(/FROM "transactions"/);
    expect(bookings.params).toEqual(
      expect.arrayContaining(["marco", "ada", "hh-alpha"]),
    );
    expect(bookings.params).not.toContain("partner");
    expect(bookings.sql).not.toContain("connection_status");
    expect(bookings.sql).toContain(`"attribution" = 'joint'`);

    const order = mcpBookingNewestFirstOrder()
      .map((part) => dialect.sqlToQuery(part).sql)
      .join(", ");
    expect(order.startsWith('"budget_transactions"."date" desc')).toBe(true);
  });
});

describe("MCP scope: members without own login (card 353804036)", () => {
  const account = (
    id: string,
    userId: string,
    attribution: string,
    householdId: string | null = "hh-alpha",
  ) => ({ id, userId, householdId, attribution });

  it("shows the owner an account in their own book labelled partner for a no-login member", () => {
    for (const attribution of ["partner", "mine", "unassigned", "joint"]) {
      expect(
        mcpHouseholdAccountVisible(
          account("og-depot", "marco", attribution),
          scope,
        ),
      ).toBe(true);
    }
  });

  it("shows bookings on the owner's partner-labelled account", () => {
    const page = selectMcpHouseholdBookings(
      [row("og-cash", "2026-10-20", "marco", "marco-partner")],
      accounts,
      scope,
    );
    expect(page.map((booking) => booking.id)).toEqual(["og-cash"]);
  });

  it("still hides another member with their own login: private, partner and unassigned", () => {
    for (const id of [
      "ada-private",
      "ada-private-linked",
      "ada-cash",
      "ada-linked",
    ]) {
      const target = accounts.find((row) => row.id === id);
      if (!target) throw new Error(`missing ${id}`);
      expect(mcpHouseholdAccountVisible(target, scope)).toBe(false);
    }
    const page = selectMcpHouseholdBookings(
      [
        row("private", "2026-10-21", "ada", "ada-private"),
        row("ada-cash", "2026-10-17", "ada", "ada-cash"),
      ],
      accounts,
      scope,
    );
    expect(page).toEqual([]);
  });

  it("still shows another login member's joint account", () => {
    const joint = accounts.find((row) => row.id === "ada-joint");
    if (!joint) throw new Error("missing ada-joint");
    expect(mcpHouseholdAccountVisible(joint, scope)).toBe(true);
  });

  it("keeps a login member's view to their own book plus joint accounts", () => {
    const adaScope = { ...scope, actorUserId: "ada" };
    expect(
      mcpHouseholdAccountVisible(
        account("ada-private", "ada", "partner"),
        adaScope,
      ),
    ).toBe(true);
    expect(
      mcpHouseholdAccountVisible(
        account("marco-giro", "marco", "mine"),
        adaScope,
      ),
    ).toBe(false);
    expect(
      mcpHouseholdAccountVisible(
        account("marco-partner", "marco", "partner"),
        adaScope,
      ),
    ).toBe(false);
  });

  it("keeps accounts outside the household out, even on the actor's id", () => {
    expect(
      mcpHouseholdAccountVisible(
        account("other-hh", "marco", "partner", "hh-beta"),
        scope,
      ),
    ).toBe(false);
    expect(
      mcpHouseholdAccountVisible(account("stranger", "zoe", "joint"), scope),
    ).toBe(false);
  });

  it("SQL read keeps own-book accounts of every label and other members only when joint", () => {
    const bookings = dialect.sqlToQuery(mcpVisibleBookingClause(scope));
    expect(bookings.sql).not.toMatch(/"attribution" in/i);
    expect(bookings.sql).toMatch(
      /"accounts"\."user_id" = \$\d+\s+OR "accounts"\."attribution" = 'joint'/,
    );
  });
});

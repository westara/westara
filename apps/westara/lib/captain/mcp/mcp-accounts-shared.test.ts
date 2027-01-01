import { describe, expect, it } from "vitest";
import { projectMcpAccounts } from "@/lib/captain/mcp/mcp-accounts-shared";

const scope = {
  actorUserId: "u1",
  householdId: "h1",
  memberUserIds: ["u1"],
};

const sampleRows = [
  {
    id: "a1",
    userId: "u1",
    householdId: "h1",
    name: "Giro",
    attribution: "mine",
    accountType: "bank_cash",
    balance: 5000,
    currency: "EUR",
    isActive: true,
  },
  {
    id: "a2",
    userId: "u1",
    householdId: "h1",
    name: "Wohnung",
    attribution: "mine",
    accountType: "home",
    balance: 300000,
    currency: "EUR",
    isActive: true,
  },
  {
    id: "a3",
    userId: "u1",
    householdId: "h1",
    name: "Auto",
    attribution: "mine",
    accountType: "vehicle",
    balance: 18000,
    currency: "EUR",
    isActive: true,
  },
  {
    id: "a4",
    userId: "u1",
    householdId: "h1",
    name: "Gold",
    attribution: "mine",
    accountType: "valuable",
    balance: 2500,
    currency: "EUR",
    isActive: true,
  },
  {
    id: "a5",
    userId: "u1",
    householdId: "h1",
    name: "Kredit",
    attribution: "mine",
    accountType: "loan",
    balance: -10000,
    currency: "EUR",
    isActive: true,
  },
];

describe("projectMcpAccounts illiquid gate", () => {
  it("omits Sachwerte rows when illiquidEnabled is false (Free / self-host)", () => {
    const page = projectMcpAccounts({
      scope,
      accounts: sampleRows,
      currency: "EUR",
      unmaskOwn: true,
      limit: 50,
      illiquidEnabled: false,
    });
    expect(page.accounts.map((a) => a.accountType)).toEqual([
      "bank_cash",
      "loan",
    ]);
    expect(page.total).toBe(2);
  });

  it("includes Sachwerte rows when illiquidEnabled is true (Solo / Family / trial)", () => {
    const page = projectMcpAccounts({
      scope,
      accounts: sampleRows,
      currency: "EUR",
      unmaskOwn: true,
      limit: 50,
      illiquidEnabled: true,
    });
    expect(page.total).toBe(5);
    expect(page.accounts.map((a) => a.accountType)).toContain("home");
  });
});

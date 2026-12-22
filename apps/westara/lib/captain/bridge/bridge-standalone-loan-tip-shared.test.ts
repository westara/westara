import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { standaloneLoanObligations } from "@/lib/captain/bridge/bridge-account-card-shared";
import { readBridgePageSources } from "@/lib/captain/bridge/bridge-page-sources-test-helpers";
import { bridgeStandaloneLoanTip } from "@/lib/captain/bridge/bridge-standalone-loan-tip-shared";

const contributing = new Set(["house"]);

const accounts = [
  {
    id: "house",
    name: "Schöner Wohnen",
    linkedLoanAccountId: "mortgage",
    totalValue: 165_474,
  },
  {
    id: "mortgage",
    name: "Kredit A",
    loanBalanceKnown: true,
    totalValue: -158_500,
    remainingPrincipalAsOf: "2026-03-12",
  },
  {
    id: "payout",
    name: "Darlehen B",
    loanBalanceKnown: true,
    totalValue: -10_000,
    remainingPrincipalAsOf: "2027-02-25",
    aisRemoteKind: null,
  },
  {
    id: "bank-loan",
    name: "Bankkredit",
    loanBalanceKnown: true,
    totalValue: -4_000,
    remainingPrincipalAsOf: "2026-01-01",
    aisRemoteKind: "loan",
  },
  {
    id: "unknown",
    name: "Unbekannt",
    loanBalanceKnown: false,
    totalValue: 0,
  },
  {
    id: "paid",
    name: "Abbezahlt",
    loanBalanceKnown: true,
    totalValue: 0,
  },
  {
    id: "paused",
    name: "Pausiert",
    isActive: false,
    loanBalanceKnown: true,
    totalValue: -500,
  },
  {
    id: "giro",
    name: "Giro",
    totalValue: 2_000,
  },
];

describe("bridgeStandaloneLoanTip", () => {
  it("lists the Kredit line and leaves a Sachwert loan on the other sheet", () => {
    const tip = bridgeStandaloneLoanTip({
      accounts,
      contributingIlliquidIds: contributing,
      contracts: [
        {
          id: "rate",
          loanAccountId: "payout",
          name: "ING Baufinanzierung",
          status: "active",
          cadence: "monthly",
          amount: 250,
          paymentAccountId: "giro",
        },
        {
          id: "mortgage-rate",
          loanAccountId: "mortgage",
          name: "Hypothek",
          status: "active",
          cadence: "monthly",
          amount: 1_240,
          paymentAccountId: "giro",
        },
      ],
      rules: [
        {
          id: "rule-1",
          payeeContains: "baufinanzierung",
          displayPayee: "Rate Haus",
          priority: 100,
          flow: "expense",
        },
      ],
    });
    const marks = standaloneLoanObligations(accounts, contributing);

    expect(tip?.loans.map((loan) => loan.id)).toEqual(["payout", "bank-loan"]);
    expect(tip?.loans.reduce((sum, loan) => sum + loan.remaining, 0)).toBe(
      marks.total,
    );
    expect(tip?.loans[0]).toMatchObject({
      name: "Darlehen B",
      remaining: -10_000,
      asOf: "2027-02-25",
      contracts: [
        {
          id: "rate",
          name: "ING Baufinanzierung",
          paymentAccountName: "Giro",
          ruleId: "rule-1",
          ruleLabel: "Rate Haus",
        },
      ],
    });
    expect(tip?.loans[1]?.asOf).toBeNull();
    expect(tip?.loans.some((loan) => loan.id === "mortgage")).toBe(false);
  });

  it("stays closed when every known loan sits inside a Sachwert", () => {
    expect(
      bridgeStandaloneLoanTip({
        accounts: accounts.filter(
          (row) => row.id !== "payout" && row.id !== "bank-loan",
        ),
        contributingIlliquidIds: contributing,
        contracts: [],
        rules: [],
      }),
    ).toBeNull();
  });
});

describe("Übersicht Finanzierung loan sheet", () => {
  const root = process.cwd();
  const card = readFileSync(
    path.join(root, "components/captain/bridge/bridge-account-card.tsx"),
    "utf8",
  );
  const sheet = readFileSync(
    path.join(
      root,
      "components/captain/bridge/bridge-financing-loan-sheet.tsx",
    ),
    "utf8",
  );
  const page = readBridgePageSources(root);
  const stream = readFileSync(
    path.join(root, "components/captain/bridge/bridge-page-stream.tsx"),
    "utf8",
  );
  const loader = readFileSync(
    path.join(root, "lib/captain/bridge/illiquid-loan-links.ts"),
    "utf8",
  );

  it("opens a sheet from the Kredit row and keeps Sonstiges plain", () => {
    expect(card).toContain("FinancingLoanSheet");
    expect(card).toContain("data-financing-loan");
    expect(card).toContain('row.id === "loan"');
    expect(card).toContain("ObligationsTitle");
    expect(sheet).toContain("CONTRACT_NAV_HREF");
    expect(sheet).toContain("?open=");
    expect(sheet).toContain("budgetRulesPageHref");
    expect(sheet).toContain("accounts-loan");
    expect(sheet).not.toContain('"/accounts');
    expect(page).toContain("loadBridgeStandaloneLoanTip");
    expect(page).toContain("promise={loanDetailPromise}");
    expect(stream).toContain("financingTip={detail.financingTip}");
    expect(loader).toContain('input.scope === "portfolio"');
  });
});

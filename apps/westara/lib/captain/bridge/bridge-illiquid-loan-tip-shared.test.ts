import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { bridgeIlliquidLoanTips } from "@/lib/captain/bridge/bridge-illiquid-loan-tip-shared";
import { readBridgePageSources } from "@/lib/captain/bridge/bridge-page-sources-test-helpers";

const house = {
  accountId: "house",
  accountType: "home",
  name: "Schöner Wohnen",
  net: 6_974,
  linkedLoan: true,
};

const mortgage = {
  id: "mortgage",
  name: "Kredit A",
  remainingPrincipalBase: 158_500,
  remainingPrincipalAsOf: "2026-03-12",
  aisRemoteKind: null,
};

describe("bridgeIlliquidLoanTips", () => {
  it("spells your value minus Restschuld and keeps the Vertrag beside it", () => {
    const tips = bridgeIlliquidLoanTips({
      footnotes: [house],
      accounts: [
        {
          id: "house",
          name: "Schöner Wohnen",
          yourValueBase: 165_474,
          linkedLoanAccountId: "mortgage",
        },
        mortgage,
        { id: "giro", name: "Giro" },
      ],
      contracts: [
        {
          id: "rate",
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
          payeeContains: "baufinanzierung",
          displayPayee: "Baufinanzierung",
          priority: 100,
          flow: "expense",
        },
      ],
    });

    expect(tips.illiquidHome?.assets).toEqual([
      {
        id: "house",
        name: "Schöner Wohnen",
        yourValue: 165_474,
        remaining: 158_500,
        net: 6_974,
        loanName: "Kredit A",
        loanAsOf: "2026-03-12",
        contracts: [
          {
            id: "rate",
            name: "Hypothek",
            status: "active",
            cadence: "monthly",
            amount: 1_240,
            paymentAccountName: "Giro",
            ruleLabel: null,
            ruleId: null,
          },
        ],
      },
    ]);
    expect(tips.illiquidHome?.moreNet).toBe(0);
  });

  it("matches a Regel only when its needle hits the linked Vertrag", () => {
    const tips = bridgeIlliquidLoanTips({
      footnotes: [house],
      accounts: [
        {
          id: "house",
          name: "Schöner Wohnen",
          yourValueBase: 165_474,
          linkedLoanAccountId: "mortgage",
        },
        mortgage,
      ],
      contracts: [
        {
          id: "rate",
          loanAccountId: "mortgage",
          name: "ING Baufinanzierung",
          status: "active",
          cadence: "monthly",
          amount: 1_240,
          paymentAccountId: null,
        },
      ],
      rules: [
        {
          payeeContains: "ing",
          priority: 300,
          flow: "expense",
        },
        {
          payeeContains: "geldautomat",
          displayPayee: "Geldautomat",
          priority: 400,
          flow: "expense",
        },
        {
          id: "rate-haus",
          payeeContains: "baufinanzierung",
          displayPayee: "Rate Haus",
          amountMin: 1_000,
          amountMax: 1_500,
          priority: 50,
          flow: "expense",
        },
        {
          payeeContains: "baufinanzierung",
          displayPayee: "Zu weit",
          amountMin: 5_000,
          amountMax: 9_000,
          priority: 200,
          flow: "expense",
        },
        {
          payeeContains: "baufinanzierung",
          displayPayee: "Einnahme",
          priority: 500,
          flow: "income",
        },
      ],
    });

    expect(tips.illiquidHome?.assets[0]?.contracts[0]?.ruleLabel).toBe(
      "Rate Haus",
    );
    expect(tips.illiquidHome?.assets[0]?.contracts[0]?.ruleId).toBe(
      "rate-haus",
    );
  });

  it("folds an unlinked sibling into the rest line and uses the bank closing", () => {
    const tips = bridgeIlliquidLoanTips({
      footnotes: [
        house,
        {
          accountId: "flat",
          accountType: "property",
          name: "Wohnung",
          net: 200_000,
          linkedLoan: false,
        },
        {
          accountId: "car",
          accountType: "vehicle",
          name: "BMW",
          net: 18_000,
          linkedLoan: false,
        },
      ],
      accounts: [
        {
          id: "house",
          name: "Schöner Wohnen",
          yourValueBase: 160_000,
          linkedLoanAccountId: "mortgage",
        },
        {
          id: "mortgage",
          name: "Bankdarlehen",
          aisRemoteKind: "loan",
          loanClosingBase: -150_000,
          remainingPrincipalBase: 1,
          remainingPrincipalAsOf: "2026-01-01",
        },
      ],
      contracts: [],
      rules: [],
    });

    const home = tips.illiquidHome?.assets[0];
    expect(home?.yourValue).toBe(156_974);
    expect(home?.remaining).toBe(150_000);
    expect(home?.loanAsOf).toBeNull();
    expect(tips.illiquidHome?.moreNet).toBe(200_000);
    expect(tips.illiquidVehicle).toBeUndefined();
  });

  it("does not open a sheet when no Darlehen is linked", () => {
    expect(
      bridgeIlliquidLoanTips({
        footnotes: [{ ...house, linkedLoan: false, net: 165_474 }],
        accounts: [
          {
            id: "house",
            name: "Schöner Wohnen",
            yourValueBase: 165_474,
            linkedLoanAccountId: null,
          },
        ],
        contracts: [],
        rules: [],
      }),
    ).toEqual({});
  });
});

describe("Übersicht Sachwerte loan sheet", () => {
  const card = readFileSync(
    path.join(
      process.cwd(),
      "components/captain/bridge/bridge-account-card.tsx",
    ),
    "utf8",
  );
  const sheet = readFileSync(
    path.join(
      process.cwd(),
      "components/captain/bridge/bridge-illiquid-loan-sheet.tsx",
    ),
    "utf8",
  );
  const page = readBridgePageSources();
  const stream = readFileSync(
    path.join(
      process.cwd(),
      "components/captain/bridge/bridge-page-stream.tsx",
    ),
    "utf8",
  );

  it("opens a sheet from the Sachwerte row instead of a hover tip", () => {
    expect(card).toContain("IlliquidLoanSheet");
    expect(card).toContain('aria-haspopup="dialog"');
    expect(card).toContain("data-illiquid-loan=");
    expect(card).not.toContain("illiquidLoanTip");
    expect(sheet).toContain(
      'dismiss={sheetSide === "bottom" ? "drag" : "overlay"}',
    );
    expect(sheet).toContain("CONTRACT_NAV_HREF");
    expect(sheet).toContain("?open=");
    expect(sheet).toContain("budgetRulesPageHref");
    expect(sheet).toContain("accounts-illiquid-loan");
    expect(sheet).not.toContain("illiquidLoanOpenContracts");
    expect(sheet).not.toContain("illiquidLoanOpenRules");
    expect(sheet).not.toContain("accountSaldoToneClass(-asset.remaining)");
    expect(page).toContain("loadBridgeIlliquidLoanTips");
    expect(page).toContain("promise={loanDetailPromise}");
    expect(stream).toContain("loanTips={detail.loanTips}");
  });
});

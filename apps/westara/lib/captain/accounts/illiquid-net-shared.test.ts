import { describe, expect, it } from "vitest";
import {
  accountsStripInventoryTotal,
  composeBridgeTotals,
  composeRemainingPrincipal,
  illiquidEquityAfterFx,
  illiquidInventoryStripStats,
  illiquidListValueState,
  illiquidNetEquityBase,
  illiquidOwnerGroupIncludedNet,
  withIlliquidAllocationSlices,
} from "@/lib/captain/accounts/illiquid-net-shared";

describe("composeRemainingPrincipal", () => {
  it("treats unlinked as 0", () => {
    expect(composeRemainingPrincipal({ linked: false })).toEqual({
      kind: "unlinked",
      amount: 0,
    });
  });

  it("uses abs(statement) for AIS loans; missing statement is unknown; 0 is known", () => {
    expect(
      composeRemainingPrincipal({
        linked: true,
        loanSource: "ais",
        statementClosingBalance: -180_000,
      }),
    ).toEqual({ kind: "known", amount: 180_000 });
    expect(
      composeRemainingPrincipal({
        linked: true,
        loanSource: "ais",
        statementClosingBalance: null,
      }),
    ).toEqual({ kind: "unknown" });
    expect(
      composeRemainingPrincipal({
        linked: true,
        loanSource: "ais",
        statementClosingBalance: 0,
      }),
    ).toEqual({ kind: "known", amount: 0 });
  });

  it("uses typed remaining on manual loans; unset is unknown — not list Wert", () => {
    expect(
      composeRemainingPrincipal({
        linked: true,
        loanSource: "manual",
        remainingPrincipal: 90_000,
      }),
    ).toEqual({ kind: "known", amount: 90_000 });
    expect(
      composeRemainingPrincipal({
        linked: true,
        loanSource: "manual",
        remainingPrincipal: null,
      }),
    ).toEqual({ kind: "unknown" });
  });
});

describe("illiquidNetEquityBase", () => {
  const remainingZero = {
    kind: "unlinked" as const,
    amount: 0 as const,
  };

  it("module off short-circuits before include / value", () => {
    expect(
      illiquidNetEquityBase({
        moduleEnabled: false,
        isActive: true,
        includeInTotal: true,
        yourValueBase: 400_000,
        remaining: remainingZero,
      }),
    ).toEqual({ contribute: false, reason: "module_off" });
  });

  it("skips inactive, unset value, unknown principal, and include-off", () => {
    expect(
      illiquidNetEquityBase({
        moduleEnabled: true,
        isActive: false,
        includeInTotal: true,
        yourValueBase: 1,
        remaining: remainingZero,
      }).contribute,
    ).toBe(false);
    expect(
      illiquidNetEquityBase({
        moduleEnabled: true,
        isActive: true,
        includeInTotal: true,
        yourValueBase: null,
        remaining: remainingZero,
      }),
    ).toEqual({ contribute: false, reason: "unset_value" });
    expect(
      illiquidNetEquityBase({
        moduleEnabled: true,
        isActive: true,
        includeInTotal: true,
        yourValueBase: 400_000,
        remaining: { kind: "unknown" },
      }),
    ).toEqual({ contribute: false, reason: "unknown_principal" });
    expect(
      illiquidNetEquityBase({
        moduleEnabled: true,
        isActive: true,
        includeInTotal: false,
        yourValueBase: 400_000,
        remaining: remainingZero,
      }),
    ).toEqual({ contribute: false, reason: "include_off" });
  });

  it("subtracts known remaining and allows negative net", () => {
    expect(
      illiquidNetEquityBase({
        moduleEnabled: true,
        isActive: true,
        includeInTotal: true,
        yourValueBase: 400_000,
        remaining: { kind: "known", amount: 180_000 },
      }),
    ).toEqual({ contribute: true, net: 220_000 });
    expect(
      illiquidNetEquityBase({
        moduleEnabled: true,
        isActive: true,
        includeInTotal: true,
        yourValueBase: 100_000,
        remaining: { kind: "known", amount: 180_000 },
      }),
    ).toEqual({ contribute: true, net: -80_000 });
  });

  it("omits a zero/zero row from the slice", () => {
    expect(
      illiquidNetEquityBase({
        moduleEnabled: true,
        isActive: true,
        includeInTotal: true,
        yourValueBase: 0,
        remaining: remainingZero,
      }),
    ).toEqual({ contribute: false, reason: "zero_slice" });
  });
});

describe("illiquidListValueState", () => {
  it("dashes when your value is unset", () => {
    expect(illiquidListValueState({ yourValue: null }).display).toBeNull();
  });

  it("whispers after-loan net when remaining is known", () => {
    expect(
      illiquidListValueState({
        yourValue: 400_000,
        linkedLoanAccountId: "loan-1",
        loanSource: "manual",
        remainingPrincipal: 90_000,
      }),
    ).toEqual({
      display: 400_000,
      whisper: "after_loan",
      net: 310_000,
    });
  });

  it("whispers remaining unknown when linked without principal", () => {
    expect(
      illiquidListValueState({
        yourValue: 400_000,
        linkedLoanAccountId: "loan-1",
        loanSource: "manual",
        remainingPrincipal: null,
      }).whisper,
    ).toBe("remaining_unknown");
  });

  it("whispers a missing rate instead of subtracting native yen or zloty", () => {
    expect(
      illiquidListValueState({
        yourValue: 12_000_000,
        yourValueBase: null,
        nativeCurrency: "JPY",
        baseCurrency: "EUR",
      }),
    ).toEqual({
      display: 12_000_000,
      whisper: "fx_missing",
      net: null,
    });
    expect(
      illiquidListValueState({
        yourValue: 500_000,
        yourValueBase: 500_000,
        nativeCurrency: "EUR",
        baseCurrency: "EUR",
        linkedLoanAccountId: "loan-pln",
        loanSource: "manual",
        loanNativeCurrency: "PLN",
        remainingPrincipal: 400_000,
        remainingPrincipalBase: null,
      }),
    ).toEqual({
      display: 500_000,
      whisper: "fx_missing",
      net: null,
    });
    expect(
      illiquidListValueState({
        yourValue: 500_000,
        yourValueBase: 500_000,
        nativeCurrency: "EUR",
        baseCurrency: "EUR",
        linkedLoanAccountId: "loan-pln",
        loanSource: "manual",
        loanNativeCurrency: "PLN",
        remainingPrincipal: null,
      }).whisper,
    ).toBe("remaining_unknown");
  });
});

describe("accountsStripInventoryTotal", () => {
  it("sums real accounts and skips illiquid rows", () => {
    expect(
      accountsStripInventoryTotal({
        rows: [
          {
            id: "home-1",
            accountType: "home",
            totalValue: 400_000,
            includeInTotal: true,
            yourValue: 400_000,
            linkedLoanAccountId: "loan-1",
          },
          {
            id: "loan-1",
            accountType: "other",
            totalValue: 0,
            remainingPrincipal: 90_000,
          },
          {
            id: "cash-1",
            accountType: "bank_cash",
            totalValue: 10_000,
          },
        ],
      }),
    ).toBe(10_000);
  });

  it("keeps a linked loan on the accounts inventory", () => {
    expect(
      accountsStripInventoryTotal({
        rows: [
          {
            id: "loan-1",
            accountType: "other",
            totalValue: 12_000,
            remainingPrincipal: 90_000,
          },
          {
            id: "cash-1",
            accountType: "bank_cash",
            totalValue: 10_000,
          },
        ],
      }),
    ).toBe(22_000);
  });

  it("is 0 when only illiquid rows are passed", () => {
    expect(
      accountsStripInventoryTotal({
        rows: [
          {
            id: "home-1",
            accountType: "home",
            totalValue: 400_000,
            includeInTotal: true,
            yourValue: 400_000,
          },
        ],
      }),
    ).toBe(0);
  });
});

describe("illiquidInventoryStripStats", () => {
  it("sums included nets and counts omitted homes separately", () => {
    expect(
      illiquidInventoryStripStats({
        moduleEnabled: true,
        rows: [
          {
            id: "home-1",
            accountType: "home",
            totalValue: 400_000,
            includeInTotal: false,
            yourValue: 400_000,
          },
          {
            id: "car-1",
            accountType: "vehicle",
            totalValue: 25_000,
            includeInTotal: true,
            yourValue: 25_000,
          },
        ],
      }),
    ).toEqual({
      includedNet: 25_000,
      includedCount: 1,
      includedIds: ["car-1"],
      assetCount: 2,
    });
  });

  it("dashes contribution when nothing is in total wealth", () => {
    expect(
      illiquidInventoryStripStats({
        moduleEnabled: true,
        rows: [
          {
            id: "home-1",
            accountType: "home",
            totalValue: 400_000,
            includeInTotal: false,
            yourValue: 400_000,
          },
        ],
      }),
    ).toEqual({
      includedNet: 0,
      includedCount: 0,
      includedIds: [],
      assetCount: 1,
    });
  });

  it("omits the group total when nothing is included", () => {
    expect(
      illiquidOwnerGroupIncludedNet({
        moduleEnabled: true,
        rows: [
          {
            id: "home-1",
            accountType: "home",
            totalValue: 4_654_665,
            includeInTotal: false,
            yourValue: 4_654_665,
          },
        ],
      }),
    ).toBeNull();
  });

  it("returns included nets for an owner group", () => {
    expect(
      illiquidOwnerGroupIncludedNet({
        moduleEnabled: true,
        rows: [
          {
            id: "car-1",
            accountType: "vehicle",
            totalValue: 25_000,
            includeInTotal: true,
            yourValue: 25_000,
          },
        ],
      }),
    ).toBe(25_000);
  });

  it("keeps an AIS statement when a typed Restschuld is also stored", () => {
    expect(
      illiquidInventoryStripStats({
        moduleEnabled: true,
        statementClosingByAccountId: { "loan-1": -180_000 },
        loanRows: [
          {
            id: "loan-1",
            accountType: "other",
            totalValue: -1,
            aisRemoteKind: "loan",
            remainingPrincipal: 0,
            remainingPrincipalBase: 0,
          },
        ],
        rows: [
          {
            id: "home-1",
            accountType: "home",
            totalValue: 400_000,
            includeInTotal: true,
            yourValue: 400_000,
            yourValueBase: 400_000,
            linkedLoanAccountId: "loan-1",
          },
        ],
      }).includedNet,
    ).toBe(220_000);
  });

  it("uses the base AIS statement instead of the typed column", () => {
    expect(
      illiquidInventoryStripStats({
        moduleEnabled: true,
        statementClosingByAccountId: { "loan-1": -200_000 },
        loanRows: [
          {
            id: "loan-1",
            accountType: "other",
            totalValue: -1,
            aisRemoteKind: "loan",
            remainingPrincipal: 1,
            remainingPrincipalBase: 1,
            loanClosingBase: -150_000,
          },
        ],
        rows: [
          {
            id: "home-1",
            accountType: "home",
            totalValue: 400_000,
            includeInTotal: true,
            yourValueBase: 400_000,
            linkedLoanAccountId: "loan-1",
          },
        ],
      }).includedNet,
    ).toBe(250_000);
  });

  it("excludes a foreign home and a PLN loan when the rate is missing", () => {
    expect(
      illiquidInventoryStripStats({
        moduleEnabled: true,
        baseCurrency: "EUR",
        rows: [
          {
            id: "home-jpy",
            accountType: "home",
            totalValue: 12_000_000,
            includeInTotal: true,
            yourValue: 12_000_000,
            nativeCurrency: "JPY",
          },
        ],
      }),
    ).toMatchObject({ includedNet: 0, includedCount: 0 });
    expect(
      illiquidInventoryStripStats({
        moduleEnabled: true,
        baseCurrency: "EUR",
        loanRows: [
          {
            id: "loan-pln",
            accountType: "other",
            totalValue: 0,
            nativeCurrency: "PLN",
            remainingPrincipal: 400_000,
          },
        ],
        rows: [
          {
            id: "home-eur",
            accountType: "home",
            totalValue: 500_000,
            includeInTotal: true,
            yourValue: 500_000,
            yourValueBase: 500_000,
            nativeCurrency: "EUR",
            linkedLoanAccountId: "loan-pln",
          },
        ],
      }),
    ).toMatchObject({ includedNet: 0, includedCount: 0 });
  });

  it("uses the base typed column for a manual loan", () => {
    expect(
      illiquidInventoryStripStats({
        moduleEnabled: true,
        loanRows: [
          {
            id: "loan-1",
            accountType: "other",
            totalValue: -100,
            remainingPrincipal: 100_000,
            remainingPrincipalBase: 90_000,
          },
        ],
        rows: [
          {
            id: "home-1",
            accountType: "home",
            totalValue: 400_000,
            includeInTotal: true,
            yourValueBase: 400_000,
            linkedLoanAccountId: "loan-1",
          },
        ],
      }).includedNet,
    ).toBe(310_000);
  });

  it("subtracts known remaining and ignores cash rows", () => {
    expect(
      illiquidInventoryStripStats({
        moduleEnabled: true,
        loanRows: [
          {
            id: "loan-1",
            accountType: "other",
            totalValue: -90_000,
            remainingPrincipal: 90_000,
          },
        ],
        rows: [
          {
            id: "home-1",
            accountType: "home",
            totalValue: 400_000,
            includeInTotal: true,
            yourValue: 400_000,
            linkedLoanAccountId: "loan-1",
          },
          {
            id: "cash-1",
            accountType: "bank_cash",
            totalValue: 10_000,
          },
        ],
      }),
    ).toEqual({
      includedNet: 310_000,
      includedCount: 1,
      includedIds: ["home-1"],
      assetCount: 1,
    });
  });
});

describe("illiquidEquityAfterFx", () => {
  it("drops a home or a loan when JPY or PLN has no rate", () => {
    const eurHome = {
      moduleEnabled: true,
      isActive: true,
      includeInTotal: true,
      yourNative: 500_000,
      yourCurrency: "EUR",
      baseCurrency: "EUR",
      rates: new Map<string, number>(),
    };
    expect(
      illiquidEquityAfterFx({
        ...eurHome,
        remaining: { kind: "known", amount: 10_000_000 },
        loanCurrency: "JPY",
      }),
    ).toEqual({ contribute: false, reason: "unknown_principal" });
    expect(
      illiquidEquityAfterFx({
        ...eurHome,
        remaining: { kind: "known", amount: 400_000 },
        loanCurrency: "PLN",
      }),
    ).toEqual({ contribute: false, reason: "unknown_principal" });
    expect(
      illiquidEquityAfterFx({
        ...eurHome,
        yourNative: 12_000_000,
        yourCurrency: "JPY",
        remaining: { kind: "unlinked", amount: 0 },
        loanCurrency: null,
      }),
    ).toEqual({ contribute: false, reason: "unset_value" });
    expect(
      illiquidEquityAfterFx({
        ...eurHome,
        yourNative: 12_000_000,
        yourCurrency: "JPY",
        remaining: { kind: "unlinked", amount: 0 },
        loanCurrency: null,
        rates: new Map([["JPY", 0.006]]),
      }),
    ).toEqual({ contribute: true, net: 72_000 });
  });
});

describe("composeBridgeTotals", () => {
  it("adds included nets onto market AUM once", () => {
    expect(
      composeBridgeTotals({
        marketAum: 100_000,
        illiquidNet: 50_000,
        contributingCount: 1,
      }),
    ).toEqual({
      marketAum: 100_000,
      illiquidNet: 50_000,
      receivableNet: 0,
      statementNet: 0,
      contributingCount: 1,
      totalWealth: 150_000,
    });
  });

  it("keeps market AUM at 0 for an illiquid-only household", () => {
    const totals = composeBridgeTotals({
      marketAum: 0,
      illiquidNet: 80_000,
      contributingCount: 2,
    });
    expect(totals.marketAum).toBe(0);
    expect(totals.totalWealth).toBe(80_000);
  });
});

describe("withIlliquidAllocationSlices", () => {
  it("adds an illiquid slice and rescales market pct to total wealth", () => {
    const slices = withIlliquidAllocationSlices(
      [
        {
          key: "cash",
          label: "Cash",
          value: 50,
          pct: 50,
          fill: "#000",
        },
        {
          key: "btc",
          label: "BTC",
          value: 50,
          pct: 50,
          fill: "#111",
        },
      ],
      100,
      1,
      200,
      "Illiquid",
      "#78716c",
    );
    expect(slices[0]?.key).toBe("illiquid");
    expect(slices[0]?.pct).toBe(50);
    expect(slices.find((s) => s.key === "cash")?.pct).toBe(25);
  });

  it("keeps an underwater-only household slice", () => {
    const slices = withIlliquidAllocationSlices(
      [] as Array<{
        key: string;
        value: number;
        pct: number;
        label: string;
        fill: string;
      }>,
      -50_000,
      1,
      -50_000,
      "Illiquid",
      "#78716c",
    );
    expect(slices).toHaveLength(1);
    expect(slices[0]?.key).toBe("illiquid");
    expect(slices[0]?.value).toBe(-50_000);
    expect(slices[0]?.pct).toBe(100);
  });
});

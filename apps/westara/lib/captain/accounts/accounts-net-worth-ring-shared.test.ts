import { describe, expect, it } from "vitest";

import {
  ACCOUNTS_NET_WORTH_ARC_GAP,
  ACCOUNTS_NET_WORTH_MIN_ARC,
  type AccountsNetWorthRing,
  type AccountsNetWorthRingRow,
  accountsNetWorthGroupForRow,
  accountsOverviewNetWorth,
  accountsWithoutBalance,
  buildAccountsNetWorthRing,
  filterAccountsByRingGroup,
  toggleRingGroup,
} from "@/lib/captain/accounts/accounts-net-worth-ring-shared";
import {
  accountsStripInventoryTotal,
  illiquidFxExcludedHomeIds,
} from "@/lib/captain/accounts/illiquid-net-shared";
import {
  illiquidIdsForLoanAbsorption,
  standaloneLoanObligations,
} from "@/lib/captain/bridge/bridge-account-card-shared";
import {
  TREASURY_RING_START_DEG,
  treasuryRingStartShare,
} from "@/lib/captain/bridge/treasury-ring-order-shared";

function row(
  accountType: string,
  totalValue: number,
  extra: Partial<AccountsNetWorthRingRow> = {},
): AccountsNetWorthRingRow & { id: string } {
  return {
    id: `${accountType}-${totalValue}-${extra.aisRemoteKind ?? "none"}`,
    accountType,
    totalValue,
    ...extra,
  };
}

function assertFinite(ring: AccountsNetWorthRing) {
  const numbers: number[] = [
    ring.grossAssets,
    ring.assetsNet,
    ring.debts,
    ring.total,
  ];
  for (const group of ring.groups) {
    numbers.push(group.net, group.count);
    if (group.share != null) numbers.push(group.share);
  }
  for (const arc of [...ring.assetArcs, ring.debtArc].filter(
    (arc) => arc != null,
  )) {
    numbers.push(arc.start, arc.length);
  }
  for (const value of numbers) {
    expect(Number.isFinite(value)).toBe(true);
  }
  for (const arc of [...ring.assetArcs, ring.debtArc].filter(
    (arc) => arc != null,
  )) {
    expect(arc.length).toBeGreaterThan(0);
    expect(arc.start).toBeGreaterThanOrEqual(0);
  }
}

describe("accountsNetWorthGroupForRow", () => {
  it("maps cash, investments, both bitcoin types, membership and leftover other", () => {
    expect(accountsNetWorthGroupForRow(row("bank_cash", 1))).toBe("cash");
    expect(accountsNetWorthGroupForRow(row("bank_portfolio", 1))).toBe(
      "investments",
    );
    expect(accountsNetWorthGroupForRow(row("btc_wallet", 1))).toBe("bitcoin");
    expect(accountsNetWorthGroupForRow(row("btc_exchange", 1))).toBe("bitcoin");
    expect(accountsNetWorthGroupForRow(row("membership", 1))).toBe(
      "membership",
    );
    expect(
      accountsNetWorthGroupForRow(
        row("other", 1, { aisRemoteKind: "membership" }),
      ),
    ).toBe("membership");
  });

  it("maps loans and leftover other through the existing loan helper", () => {
    expect(accountsNetWorthGroupForRow(row("loan", -1))).toBe("debts");
    expect(accountsNetWorthGroupForRow(row("other", -1))).toBe("debts");
    expect(
      accountsNetWorthGroupForRow(row("other", -1, { aisRemoteKind: "loan" })),
    ).toBe("debts");
    expect(
      accountsNetWorthGroupForRow(row("other", -1, { aisRemoteKind: null })),
    ).toBe("debts");
    expect(accountsNetWorthGroupForRow(row("home", 1))).toBeNull();
  });
});

describe("buildAccountsNetWorthRing", () => {
  it("equals accountsStripInventoryTotal for mixed fixtures", () => {
    const rows = [
      row("bank_cash", 12_500.5),
      row("bank_cash", -400),
      row("bank_portfolio", 80_000),
      row("btc_wallet", 3_000),
      row("btc_exchange", 1_250),
      row("membership", 800),
      row("other", 200, { aisRemoteKind: "membership" }),
      row("loan", -15_000),
      row("other", 0),
      row("home", 400_000),
    ];
    const ring = buildAccountsNetWorthRing(rows);
    expect(ring.total).toBe(accountsStripInventoryTotal({ rows }));
    expect(ring.total).toBe(
      12_500.5 - 400 + 80_000 + 3_000 + 1_250 + 800 + 200 - 15_000,
    );
    assertFinite(ring);
  });

  it("keeps only groups that have rows, in the header ring order", () => {
    const ring = buildAccountsNetWorthRing([
      row("btc_exchange", 10),
      row("loan", -2),
      row("bank_cash", 5),
      row("bank_portfolio", 20),
    ]);
    expect(ring.groups.map((group) => group.group)).toEqual([
      "investments",
      "cash",
      "bitcoin",
      "debts",
    ]);
    expect(ring.assetArcs.map((arc) => arc.group)).toEqual([
      "investments",
      "cash",
      "bitcoin",
    ]);
    expect(ring.assetArcs[0]?.start).toBeCloseTo(treasuryRingStartShare());
    expect(treasuryRingStartShare()).toBeCloseTo(0.75);
    expect(TREASURY_RING_START_DEG).toBe(-90);
  });

  it("renders an empty household as a track-only ring at zero", () => {
    const ring = buildAccountsNetWorthRing([]);
    expect(ring.groups).toEqual([]);
    expect(ring.grossAssets).toBe(0);
    expect(ring.debts).toBe(0);
    expect(ring.total).toBe(0);
    expect(ring.assetArcs).toEqual([]);
    expect(ring.debtArc).toBeNull();
    assertFinite(ring);
  });

  it("lists all-zero groups with no share and no arcs", () => {
    const ring = buildAccountsNetWorthRing([
      row("bank_cash", 0),
      row("bank_portfolio", 0),
      row("loan", 0),
    ]);
    expect(ring.total).toBe(0);
    expect(ring.assetArcs).toEqual([]);
    expect(ring.debtArc).toBeNull();
    expect(ring.groups.every((group) => group.share == null)).toBe(true);
    expect(ring.groups.map((group) => group.net)).toEqual([0, 0, 0]);
    assertFinite(ring);
  });

  it("shows a negative total when debts exceed assets", () => {
    const ring = buildAccountsNetWorthRing([
      row("bank_cash", 1_000),
      row("loan", -4_500),
    ]);
    expect(ring.total).toBe(-3_500);
    expect(ring.grossAssets).toBe(1_000);
    expect(ring.debts).toBe(-4_500);
    expect(ring.debtArc?.fullCircle).toBe(true);
    expect(ring.debtArc?.length).toBe(1);
    const cash = ring.groups.find((group) => group.group === "cash");
    const debts = ring.groups.find((group) => group.group === "debts");
    expect(cash?.share).toBe(1);
    expect(debts?.share).toBe(4.5);
    assertFinite(ring);
  });

  it("draws a single positive group as a full circle", () => {
    const ring = buildAccountsNetWorthRing([row("bank_portfolio", 42_000)]);
    expect(ring.assetArcs).toEqual([
      {
        group: "investments",
        start: treasuryRingStartShare(),
        length: 1,
        fullCircle: true,
      },
    ]);
    expect(ring.debtArc).toBeNull();
    assertFinite(ring);
  });

  it("draws debts-only as a full inner circle and a negative total", () => {
    const ring = buildAccountsNetWorthRing([
      row("loan", -9_000),
      row("other", -1_000),
    ]);
    expect(ring.assetArcs).toEqual([]);
    expect(ring.grossAssets).toBe(0);
    expect(ring.debtArc).toEqual({
      group: "debts",
      start: treasuryRingStartShare(),
      length: 1,
      fullCircle: true,
    });
    expect(ring.groups[0]?.share).toBeNull();
    expect(ring.total).toBe(-10_000);
    assertFinite(ring);
  });

  it("keeps assets minus debts equal to the total when cash is overdrawn", () => {
    const rows = [
      row("bank_cash", -250),
      row("bank_portfolio", 1_000),
      row("loan", -400),
    ];
    const ring = buildAccountsNetWorthRing(rows);
    expect(ring.assetsNet).toBe(750);
    expect(ring.debts).toBe(-400);
    expect(ring.grossAssets).toBe(1_000);
    expect(ring.assetsNet + ring.debts).toBe(ring.total);
    expect(ring.total).toBe(accountsStripInventoryTotal({ rows }));
    assertFinite(ring);
  });

  it("counts an unknown non-illiquid type in other", () => {
    const unknown = row("stamp_collection", 40);
    const rows = [row("bank_cash", 100), unknown, row("home", 900)];
    const ring = buildAccountsNetWorthRing(rows);
    expect(accountsNetWorthGroupForRow(unknown)).toBe("other");
    expect(ring.groups.find((group) => group.group === "other")?.net).toBe(40);
    expect(ring.total).toBe(140);
    expect(ring.total).toBe(accountsStripInventoryTotal({ rows }));
    expect(ring.assetsNet + ring.debts).toBe(ring.total);
    assertFinite(ring);
  });

  it("keeps an overdrawn cash group in the total and legend without an asset slice", () => {
    const ring = buildAccountsNetWorthRing([
      row("bank_cash", -250),
      row("bank_portfolio", 1_000),
    ]);
    expect(ring.assetArcs.map((arc) => arc.group)).toEqual(["investments"]);
    expect(
      ring.groups.find((group) => group.group === "cash")?.share,
    ).toBeNull();
    expect(ring.groups.find((group) => group.group === "cash")?.net).toBe(-250);
    expect(ring.total).toBe(750);
    assertFinite(ring);
  });

  it("treats an unknown loan balance of 0 as a debt row with no arc", () => {
    const ring = buildAccountsNetWorthRing([
      row("bank_cash", 2_000),
      row("loan", 0),
    ]);
    expect(ring.groups.map((group) => group.group)).toContain("debts");
    expect(ring.debts).toBe(0);
    expect(ring.debtArc).toBeNull();
    expect(ring.total).toBe(2_000);
    assertFinite(ring);
  });

  it("gives a tiny non-zero slice the minimum visual length and keeps gaps inside the circle", () => {
    const ring = buildAccountsNetWorthRing([
      row("bank_cash", 1),
      row("bank_portfolio", 10_000),
      row("btc_wallet", 1),
    ]);
    const tiny = ring.assetArcs.filter(
      (arc) => arc.group === "cash" || arc.group === "bitcoin",
    );
    expect(tiny.every((arc) => arc.length >= ACCOUNTS_NET_WORTH_MIN_ARC)).toBe(
      true,
    );
    const used =
      ring.assetArcs.reduce((sum, arc) => sum + arc.length, 0) +
      ring.assetArcs.length * ACCOUNTS_NET_WORTH_ARC_GAP;
    expect(used).toBeLessThanOrEqual(1 + 1e-9);
    const cashShare = ring.groups.find(
      (group) => group.group === "cash",
    )?.share;
    expect(cashShare).toBeLessThan(ACCOUNTS_NET_WORTH_MIN_ARC);
    assertFinite(ring);
  });

  it("matches Overview when a home nets its linked loan", () => {
    const rows = [
      row("bank_cash", 100_000, { id: "cash" }),
      row("home", 500_000, {
        id: "home",
        yourValue: 500_000,
        includeInTotal: true,
        linkedLoanAccountId: "loan",
      }),
      row("loan", -300_000, {
        id: "loan",
        remainingPrincipal: 300_000,
        loanBalanceKnown: true,
      }),
    ];
    const overview = accountsOverviewNetWorth({
      rows,
      moduleEnabled: true,
    });
    const ring = buildAccountsNetWorthRing(rows, { moduleEnabled: true });
    expect(overview.total).toBe(300_000);
    expect(ring.total).toBe(overview.total);
    expect(ring.total).toBe(300_000);
    expect(ring.debts).toBe(0);
    expect(ring.assetsNet + ring.debts).toBe(ring.total);
    expect(ring.groups.some((group) => group.group === "debts")).toBe(false);
    expect(
      ring.groups.find((group) => group.group === "illiquid"),
    ).toMatchObject({
      group: "illiquid",
      net: 200_000,
      count: 1,
      share: 200_000 / 300_000,
    });
    expect(
      ring.groups
        .filter((group) => group.group !== "debts")
        .reduce((sum, group) => sum + group.net, 0),
    ).toBe(ring.assetsNet);
    assertFinite(ring);
  });

  it("leaves a SEK home and its EUR mortgage out of Übersicht and the Konten ring", () => {
    const rows = [
      row("home", 3_200_000, {
        id: "sek-home",
        includeInTotal: true,
        isActive: true,
        yourValue: 3_200_000,
        yourValueBase: null,
        nativeCurrency: "SEK",
        linkedLoanAccountId: "eur-mortgage",
      }),
      row("other", -210_000, {
        id: "eur-mortgage",
        aisRemoteKind: "loan",
        nativeCurrency: "EUR",
        loanBalanceKnown: true,
        isActive: true,
      }),
    ];
    const overview = accountsOverviewNetWorth({
      rows,
      moduleEnabled: true,
      baseCurrency: "EUR",
    });
    const ring = buildAccountsNetWorthRing(rows, {
      moduleEnabled: true,
      baseCurrency: "EUR",
    });
    expect(overview.includedNet).toBe(0);
    expect(overview.loanObligation).toBe(0);
    expect(overview.total).toBe(0);
    expect(overview.absorbedLoanIds.has("eur-mortgage")).toBe(true);
    expect(ring.total).toBe(0);
    expect(ring.debts).toBe(0);

    const excluded = illiquidFxExcludedHomeIds({
      rows,
      moduleEnabled: true,
      baseCurrency: "EUR",
    });
    expect(excluded).toEqual(["sek-home"]);
    const overviewLoans = standaloneLoanObligations(
      rows.map((item) => ({
        id: item.id,
        isActive: item.isActive,
        loanBalanceKnown: item.loanBalanceKnown,
        totalValue: item.totalValue,
        linkedLoanAccountId: item.linkedLoanAccountId,
      })),
      illiquidIdsForLoanAbsorption([], excluded),
    );
    expect(overviewLoans.total).toBe(0);
    expect(overviewLoans.marks["eur-mortgage"]).toBeUndefined();
  });

  it("still counts a loan when the home is left out for a reason other than FX", () => {
    const rows = [
      row("home", 18_000, {
        id: "hidden-house",
        includeInTotal: false,
        yourValue: 18_000,
        yourValueBase: null,
        nativeCurrency: "SEK",
        linkedLoanAccountId: "excluded-loan",
      }),
      row("other", -4_000, {
        id: "excluded-loan",
        aisRemoteKind: "loan",
        nativeCurrency: "EUR",
        loanBalanceKnown: true,
      }),
    ];
    const overview = accountsOverviewNetWorth({
      rows,
      moduleEnabled: true,
      baseCurrency: "EUR",
    });
    expect(overview.loanObligation).toBe(-4_000);
    expect(overview.absorbedLoanIds.has("excluded-loan")).toBe(false);
  });

  it("keeps the AIS statement when a typed Restschuld is stored", () => {
    const rows = [
      row("bank_cash", 100_000, { id: "cash" }),
      row("home", 0, {
        id: "home",
        yourValueBase: 400_000,
        includeInTotal: true,
        linkedLoanAccountId: "loan",
      }),
      row("other", 0, {
        id: "loan",
        aisRemoteKind: "loan",
        remainingPrincipal: 0,
        remainingPrincipalBase: 0,
        loanClosingBase: -180_000,
        loanBalanceKnown: true,
      }),
    ];
    const overview = accountsOverviewNetWorth({
      rows,
      moduleEnabled: true,
      statementClosingByAccountId: { loan: -1 },
    });
    const ring = buildAccountsNetWorthRing(rows, {
      moduleEnabled: true,
      statementClosingByAccountId: { loan: -1 },
    });
    expect(overview.includedNet).toBe(220_000);
    expect(overview.total).toBe(320_000);
    expect(ring.total).toBe(overview.total);
    assertFinite(ring);
  });

  it("matches Overview when the book has no property", () => {
    const rows = [
      row("bank_cash", 100_000, { id: "cash" }),
      row("bank_portfolio", 50_000, { id: "depot" }),
    ];
    const overview = accountsOverviewNetWorth({
      rows,
      moduleEnabled: true,
    });
    const ring = buildAccountsNetWorthRing(rows, { moduleEnabled: true });
    expect(overview.total).toBe(150_000);
    expect(ring.total).toBe(overview.total);
    expect(ring.assetsNet + ring.debts).toBe(ring.total);
    assertFinite(ring);
  });

  it("uses no gap when a single asset arc is not a full circle", () => {
    const ring = buildAccountsNetWorthRing([
      row("bank_cash", 100),
      row("loan", -40),
    ]);
    expect(ring.assetArcs).toHaveLength(1);
    expect(ring.assetArcs[0]?.fullCircle).toBe(true);
    expect(ring.debtArc?.length).toBeCloseTo(0.4);
    expect(ring.debtArc?.start).toBeCloseTo(treasuryRingStartShare());
    assertFinite(ring);
  });
});

describe("Übersicht scope and FX book", () => {
  const book = {
    marketAum: 90_000,
    cashAum: 30_000,
    investedAum: 60_000,
    btcAum: 10_000,
    marks: {
      cash: { value: 40_000, cash: 30_000, invested: 0 },
      depot: { value: 50_000, cash: 0, invested: 50_000 },
      btc: { value: 10_000, cash: 0, invested: 10_000 },
    },
  };

  const rows = [
    row("bank_cash", 100_000, { id: "cash" }),
    row("bank_portfolio", 80_000, { id: "depot" }),
    row("btc_wallet", 20_000, { id: "btc" }),
    row("home", 500_000, {
      id: "home",
      yourValue: 500_000,
      includeInTotal: true,
      linkedLoanAccountId: "loan",
    }),
    row("loan", -300_000, {
      id: "loan",
      remainingPrincipal: 300_000,
      loanBalanceKnown: true,
    }),
    row("loan", -20_000, {
      id: "standalone",
      remainingPrincipal: 20_000,
      loanBalanceKnown: true,
    }),
    row("loan", -15_000, {
      id: "inactive",
      isActive: false,
      remainingPrincipal: 15_000,
      loanBalanceKnown: true,
    }),
    row("vehicle", 40_000, {
      id: "vehicle",
      yourValue: 40_000,
      includeInTotal: false,
    }),
  ];

  it("lists a classified membership share on its own line", () => {
    const rows = [
      row("bank_cash", 100, { id: "cash" }),
      row("membership", 500, { id: "share" }),
    ];
    const ring = buildAccountsNetWorthRing(rows, {
      marketBook: {
        marketAum: 600,
        cashAum: 600,
        investedAum: 0,
        btcAum: 0,
        marks: {
          cash: { value: 100, cash: 100, invested: 0, btc: 0 },
          share: { value: 500, cash: 500, invested: 0, btc: 0 },
        },
      },
    });
    expect(ring.groups.map((group) => group.group)).toEqual([
      "cash",
      "membership",
    ]);
    expect(ring.groups.find((group) => group.group === "cash")?.net).toBe(100);
    expect(ring.groups.find((group) => group.group === "membership")?.net).toBe(
      500,
    );
    expect(
      ring.groups.find((group) => group.group === "other"),
    ).toBeUndefined();
    expect(ring.groups.reduce((sum, group) => sum + group.net, 0)).toBe(600);
    expect(ring.total).toBe(600);
    assertFinite(ring);
  });

  it("pulls a connected share on an other host out of Bargeld", () => {
    const rows = [
      row("bank_cash", 100, { id: "cash" }),
      row("other", 500, { id: "share", aisRemoteKind: "membership" }),
    ];
    const ring = buildAccountsNetWorthRing(rows, {
      marketBook: {
        marketAum: 600,
        cashAum: 600,
        investedAum: 0,
        btcAum: 0,
        marks: {
          cash: { value: 100, cash: 100, invested: 0, btc: 0 },
          share: { value: 500, cash: 500, invested: 0, btc: 0 },
        },
      },
    });
    expect(ring.groups.find((group) => group.group === "cash")?.net).toBe(100);
    expect(ring.groups.find((group) => group.group === "membership")?.net).toBe(
      500,
    );
    expect(ring.total).toBe(600);
    assertFinite(ring);
  });

  it("pulls a Bauspar cash row out of Bargeld", () => {
    const rows = [
      row("bank_cash", 100, { id: "giro" }),
      row("bank_cash", 8_000, { id: "bauspar", aisRemoteKind: "bausparen" }),
    ];
    const ring = buildAccountsNetWorthRing(rows, {
      marketBook: {
        marketAum: 8_100,
        cashAum: 8_100,
        investedAum: 0,
        btcAum: 0,
        marks: {
          giro: { value: 100, cash: 100, invested: 0, btc: 0 },
          bauspar: { value: 8_000, cash: 8_000, invested: 0, btc: 0 },
        },
      },
    });
    expect(ring.groups.map((group) => group.group)).toEqual([
      "cash",
      "bausparen",
    ]);
    expect(ring.groups.find((group) => group.group === "cash")?.net).toBe(100);
    expect(ring.groups.find((group) => group.group === "bausparen")?.net).toBe(
      8_000,
    );
    expect(ring.total).toBe(8_100);
    assertFinite(ring);
  });

  it("splits household Bauspar out of the cash sleeve", () => {
    const ring = buildAccountsNetWorthRing(
      [
        row("bank_cash", 1_000, { id: "giro" }),
        row("bank_cash", 4_000, { id: "bauspar", aisRemoteKind: "bausparen" }),
      ],
      {
        scope: "household",
        marketBook: {
          marketAum: 5_000,
          cashAum: 5_000,
          investedAum: 0,
          btcAum: 0,
          marks: {
            giro: { value: 1_000, cash: 1_000, invested: 0, btc: 0 },
            bauspar: { value: 4_000, cash: 4_000, invested: 0, btc: 0 },
          },
        },
      },
    );
    expect(ring.groups.find((group) => group.group === "cash")?.net).toBe(
      1_000,
    );
    expect(ring.groups.find((group) => group.group === "bausparen")?.net).toBe(
      4_000,
    );
    expect(ring.total).toBe(5_000);
    assertFinite(ring);
  });

  it("omits a zero-balance Bauspar row from the legend", () => {
    const ring = buildAccountsNetWorthRing([
      row("bank_cash", 40, { id: "giro" }),
      row("bank_cash", 0, { id: "bauspar", aisRemoteKind: "bausparen" }),
    ]);
    expect(
      ring.groups.find((group) => group.group === "bausparen"),
    ).toBeUndefined();
    expect(ring.groups.find((group) => group.group === "cash")?.net).toBe(40);
  });

  it("omits a zero-balance membership from the legend", () => {
    const withBook = buildAccountsNetWorthRing(
      [
        row("bank_cash", 100, { id: "cash" }),
        row("membership", 0, { id: "share" }),
      ],
      {
        marketBook: {
          marketAum: 100,
          cashAum: 100,
          investedAum: 0,
          btcAum: 0,
          marks: {
            cash: { value: 100, cash: 100, invested: 0, btc: 0 },
            share: { value: 0, cash: 0, invested: 0, btc: 0 },
          },
        },
      },
    );
    expect(
      withBook.groups.find((group) => group.group === "membership"),
    ).toBeUndefined();
    expect(withBook.total).toBe(100);

    const withoutBook = buildAccountsNetWorthRing([
      row("bank_cash", 40),
      row("membership", 0),
    ]);
    expect(
      withoutBook.groups.find((group) => group.group === "membership"),
    ).toBeUndefined();
    expect(withoutBook.total).toBe(40);
  });

  it("splits a household share out of the cash sleeve and keeps the total", () => {
    const ring = buildAccountsNetWorthRing(
      [
        row("bank_cash", 1_000, { id: "giro" }),
        row("membership", 5_000, { id: "share" }),
        row("loan", -200, { id: "loan", loanBalanceKnown: true }),
      ],
      {
        scope: "household",
        marketBook: {
          marketAum: 6_000,
          cashAum: 6_000,
          investedAum: 0,
          btcAum: 0,
          marks: {
            giro: { value: 1_000, cash: 1_000, invested: 0, btc: 0 },
            share: { value: 5_000, cash: 5_000, invested: 0, btc: 0 },
          },
        },
      },
    );
    expect(ring.groups.map((group) => group.group)).toEqual([
      "cash",
      "membership",
      "debts",
    ]);
    expect(ring.groups.find((group) => group.group === "cash")?.net).toBe(
      1_000,
    );
    expect(ring.groups.find((group) => group.group === "membership")?.net).toBe(
      5_000,
    );
    expect(ring.total).toBe(6_000 - 200);
    assertFinite(ring);
  });

  it("uses the FX market book instead of the registry sum", () => {
    const ring = buildAccountsNetWorthRing(rows, {
      moduleEnabled: true,
      marketBook: book,
    });
    // Registry market is 100k+80k+20k. The book is 90k. Equity 200k. Standalone −20k.
    expect(ring.total).toBe(90_000 + 200_000 - 20_000);
    expect(ring.debts).toBe(-20_000);
    expect(ring.groups.find((group) => group.group === "illiquid")?.net).toBe(
      200_000,
    );
    expect(ring.groups.find((group) => group.group === "debts")?.count).toBe(1);
    const marketGroups = ring.groups.filter(
      (group) => group.group !== "illiquid" && group.group !== "debts",
    );
    expect(marketGroups.reduce((sum, group) => sum + group.net, 0)).toBe(
      90_000,
    );
    expect(ring.assetsNet + ring.debts).toBe(ring.total);
    assertFinite(ring);
  });

  it("follows household focus: cash sleeve plus Restschuld, no Sachwerte", () => {
    const ring = buildAccountsNetWorthRing(rows, {
      moduleEnabled: true,
      marketBook: book,
      scope: "household",
    });
    expect(ring.total).toBe(30_000 - 20_000);
    expect(ring.groups.map((group) => group.group)).toEqual(["cash", "debts"]);
    expect(ring.groups.find((group) => group.group === "cash")?.net).toBe(
      30_000,
    );
    expect(ring.assetsNet + ring.debts).toBe(ring.total);
    assertFinite(ring);
  });

  it("follows portfolio focus: invested sleeve only", () => {
    const ring = buildAccountsNetWorthRing(rows, {
      moduleEnabled: true,
      marketBook: book,
      scope: "portfolio",
    });
    expect(ring.total).toBe(60_000);
    expect(ring.debts).toBe(0);
    expect(ring.groups.some((group) => group.group === "illiquid")).toBe(false);
    expect(ring.groups.some((group) => group.group === "debts")).toBe(false);
    expect(ring.groups.some((group) => group.group === "cash")).toBe(false);
    expect(ring.groups.reduce((sum, group) => sum + group.net, 0)).toBe(60_000);
    expect(ring.assetsNet + ring.debts).toBe(ring.total);
    assertFinite(ring);
  });
});

describe("toggleRingGroup", () => {
  it("selects, switches, and clears on the same group", () => {
    expect(toggleRingGroup(null, "cash")).toBe("cash");
    expect(toggleRingGroup("cash", "bitcoin")).toBe("bitcoin");
    expect(toggleRingGroup("bitcoin", "bitcoin")).toBeNull();
  });
});

describe("filterAccountsByRingGroup", () => {
  const rows = [
    row("bank_cash", 10),
    row("bank_portfolio", 20),
    row("btc_wallet", 3),
    row("loan", -4),
    row("membership", 1),
  ];

  it("returns every row in order when the filter is null", () => {
    expect(filterAccountsByRingGroup(rows, null)).toEqual(rows);
  });

  it("keeps only the group's rows and preserves order", () => {
    expect(
      filterAccountsByRingGroup(
        [row("bank_cash", 1), row("loan", -2), row("bank_cash", 3)],
        "cash",
      ).map((item) => item.totalValue),
    ).toEqual([1, 3]);
    expect(filterAccountsByRingGroup(rows, "bitcoin")).toEqual([rows[2]]);
    expect(filterAccountsByRingGroup(rows, "debts")).toEqual([rows[3]]);
    expect(filterAccountsByRingGroup(rows, "membership")).toEqual([rows[4]]);
    expect(filterAccountsByRingGroup(rows, "other")).toEqual([]);
  });

  it("keeps a contributing home on the Sachwerte filter", () => {
    const home = row("home", 500_000, {
      id: "home",
      includeInTotal: true,
      yourValue: 500_000,
    });
    const cash = row("bank_cash", 10, { id: "cash" });
    expect(
      filterAccountsByRingGroup([cash, home], "illiquid", {
        includedIds: new Set(["home"]),
      }),
    ).toEqual([home]);
  });

  it("filters household cash by the cash sleeve, including a depot", () => {
    const cash = row("bank_cash", 10, { id: "cash" });
    const depot = row("bank_portfolio", 50, { id: "depot" });
    expect(
      filterAccountsByRingGroup([cash, depot], "cash", {
        scope: "household",
        marks: {
          cash: { value: 10, cash: 10, invested: 0 },
          depot: { value: 50, cash: 5, invested: 45 },
        },
      }).map((item) => item.id),
    ).toEqual(["cash", "depot"]);
  });

  it("keeps a cash-classified share on the Mitgliedschaft filter", () => {
    const cash = row("bank_cash", 10, { id: "cash" });
    const share = row("other", 500, {
      id: "share",
      aisRemoteKind: "membership",
    });
    const marks = {
      cash: { value: 10, cash: 10, invested: 0, btc: 0 },
      share: { value: 500, cash: 500, invested: 0, btc: 0 },
    };
    expect(
      filterAccountsByRingGroup([cash, share], "cash", { marks }).map(
        (item) => item.id,
      ),
    ).toEqual(["cash"]);
    expect(
      filterAccountsByRingGroup([cash, share], "membership", { marks }).map(
        (item) => item.id,
      ),
    ).toEqual(["share"]);
  });
});

describe("credit cards are debts", () => {
  it("groups a card under debts and subtracts it from net worth", () => {
    expect(accountsNetWorthGroupForRow(row("credit_card", -686.95))).toBe(
      "debts",
    );
    const ring = buildAccountsNetWorthRing([
      row("bank_cash", 1000),
      row("credit_card", -686.95),
    ]);
    expect(ring.groups.map((group) => group.group)).toEqual(["cash", "debts"]);
    expect(ring.total).toBeCloseTo(313.05, 2);
    // Headline split matches the debts group.
    expect(ring.debts).toBeCloseTo(-686.95, 2);
    expect(ring.assetsNet).toBeCloseTo(1000, 2);
    expect(ring.debtArc).not.toBeNull();
    assertFinite(ring);
  });
});

describe("accountsWithoutBalance", () => {
  const missing = row("bank_cash", 0, {
    name: "SYNTH Giro",
    balanceMissing: { bookingCount: 43, lastBookingDate: "2030-03-18" },
  });
  const answer = (rows: AccountsNetWorthRingRow[]) =>
    accountsWithoutBalance(rows, buildAccountsNetWorthRing(rows));

  it("calls the total unknown when nothing else is in it", () => {
    expect(answer([missing])).toEqual({
      count: 1,
      name: "SYNTH Giro",
      nothingKnown: true,
    });
    expect(answer([missing, row("bank_cash", 0)])).toMatchObject({
      nothingKnown: true,
    });
  });

  it("names the account when the total has other values or debts", () => {
    expect(answer([missing, row("bank_cash", 100)])).toMatchObject({
      name: "SYNTH Giro",
      nothingKnown: false,
    });
    expect(answer([missing, row("loan", -100)])).toMatchObject({
      nothingKnown: false,
    });
  });

  it("says nothing without such an account or for an archived one", () => {
    expect(answer([row("bank_cash", 0)])).toBeNull();
    expect(answer([{ ...missing, isActive: false }])).toBeNull();
  });
});

describe("linked-loan absorption when Sachwerte are hidden on Free or self-host", () => {
  it("does not double-count a linked loan on Free or self-host while keeping standalone loans", () => {
    const rows = [
      row("bank_cash", 50_000, { id: "cash" }),
      row("home", 400_000, {
        id: "home-1",
        yourValue: 400_000,
        yourValueBase: 400_000,
        includeInTotal: true,
        linkedLoanAccountId: "mortgage-1",
      }),
      row("loan", -200_000, {
        id: "mortgage-1",
        remainingPrincipal: 200_000,
        remainingPrincipalBase: 200_000,
        loanBalanceKnown: true,
      }),
      row("other", -10_000, {
        id: "car-loan",
        aisRemoteKind: "loan",
        loanBalanceKnown: true,
      }),
    ];

    const solo = accountsOverviewNetWorth({ rows, moduleEnabled: true });
    expect(solo.includedNet).toBe(200_000);
    expect(solo.loanObligation).toBe(-10_000);
    expect(solo.total).toBe(240_000);
    expect(solo.absorbedLoanIds.has("mortgage-1")).toBe(true);

    // Downgrade to Free / self-host: home is hidden and excluded from totals,
    // and its linked mortgage stays absorbed instead of turning into standalone debt.
    const free = accountsOverviewNetWorth({ rows, moduleEnabled: false });
    expect(free.includedNet).toBe(0);
    expect(free.includedCount).toBe(0);
    expect(free.loanObligation).toBe(-10_000);
    expect(free.total).toBe(40_000);
    expect(free.absorbedLoanIds.has("mortgage-1")).toBe(true);
    expect(free.absorbedLoanIds.has("car-loan")).toBe(false);
  });
});

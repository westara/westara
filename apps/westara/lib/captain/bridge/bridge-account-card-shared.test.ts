import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  type BridgeAccountCardSource,
  type BridgeAccountSummaryId,
  bridgeAccountCardNeedsDenseRows,
  bridgeAccountLiveMarksFromRows,
  bridgeAccountSummaryId,
  bridgeDesignatedPortemonnaiePresent,
  countBridgeFxMissingItems,
  projectBridgeAccountCard,
  shiftBridgeAccountCardToTotal,
  standaloneLoanObligations,
} from "@/lib/captain/bridge/bridge-account-card-shared";
import { readBridgePageSources } from "@/lib/captain/bridge/bridge-page-sources-test-helpers";

function row(
  patch: Partial<BridgeAccountCardSource> &
    Pick<BridgeAccountCardSource, "accountType">,
): BridgeAccountCardSource {
  return {
    totalValue: 0,
    positionCount: 0,
    ...patch,
  };
}

const labelFor = (row: { id: BridgeAccountSummaryId; count: number }) =>
  row.count > 1 ? `${row.id}:many` : row.id;

describe("bridgeAccountCardNeedsDenseRows", () => {
  it("keeps the two-line rows through eight types", () => {
    expect(bridgeAccountCardNeedsDenseRows(8)).toBe(false);
    expect(bridgeAccountCardNeedsDenseRows(9)).toBe(true);
  });

  it("collapses the subline only beside the desktop chart", () => {
    const root = process.cwd();
    const card = readFileSync(
      path.join(root, "components/captain/bridge/bridge-account-card.tsx"),
      "utf8",
    );
    const css = readFileSync(path.join(root, "app/globals.css"), "utf8");
    expect(card).toContain("bridgeAccountCardNeedsDenseRows");
    expect(card).toContain("bridge-account-card--dense");
    expect(css).toMatch(
      /\.bridge-chapter--wealth:has\(> \.bridge-account-card-slot\) > \.bridge-overview-pulse \{[^}]*align-self: stretch/,
    );
    expect(css).toMatch(
      /\.bridge-chapter--wealth:has\(> \.bridge-account-card-slot\)\s*>\s*\.bridge-overview-pulse\s+\.bridge-net-worth-trend__series \{[^}]*min-height: 14\.5rem/,
    );
    const denseAt = css.indexOf(
      ".bridge-account-card--dense .bridge-account-card__sub",
    );
    expect(denseAt).toBeGreaterThan(0);
    const mediaAt = css.lastIndexOf("@media", denseAt);
    expect(css.slice(mediaAt, denseAt)).toContain("min-width: 1024px");
    expect(css).toContain(
      ".bridge-chapter--wealth:has(> .bridge-account-card-slot) > .bridge-overview-lower",
    );
    expect(css).toContain("container-name: bridge-wealth");
    expect(css).toContain("@container bridge-wealth (min-width: 64rem)");
    expect(css).toContain("grid-template-columns: subgrid");
    expect(css.slice(denseAt, denseAt + 280)).toContain("position: absolute");
  });
});

describe("Konten mix bar", () => {
  it("opens the section share from a tap, not a hover-only tooltip", () => {
    const card = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/bridge/bridge-account-card.tsx",
      ),
      "utf8",
    );
    const mix = card.slice(
      card.indexOf("function SectionMixSegment"),
      card.indexOf("function ObligationsTitle"),
    );
    expect(mix).toContain("<Popover>");
    expect(mix).toContain("openOnHover={canHover}");
    expect(mix).toContain("bridge-account-card__mix-seg");
    expect(mix).not.toContain("<Tooltip");
  });

  it("keeps a small section on the bar", () => {
    const css = readFileSync(
      path.join(process.cwd(), "app/globals.css"),
      "utf8",
    );
    const rule = css.slice(
      css.indexOf(".bridge-account-card__mix-seg {"),
      css.indexOf(".bridge-account-card__mix-seg::after"),
    );
    expect(rule).toContain("min-width: 0.25rem");
  });
});

describe("standaloneLoanObligations", () => {
  it("counts a payout loan and leaves a contributing Sachwert loan out", () => {
    const result = standaloneLoanObligations(
      [
        {
          id: "house",
          linkedLoanAccountId: "mortgage",
          totalValue: 165474,
        },
        {
          id: "mortgage",
          loanBalanceKnown: true,
          totalValue: -158500,
        },
        {
          id: "payout",
          loanBalanceKnown: true,
          totalValue: -10000,
        },
        {
          id: "unknown",
          loanBalanceKnown: false,
          totalValue: 0,
        },
        {
          id: "paid",
          loanBalanceKnown: true,
          totalValue: 0,
        },
        {
          id: "hidden-house",
          linkedLoanAccountId: "excluded-loan",
          totalValue: 18000,
        },
        {
          id: "excluded-loan",
          loanBalanceKnown: true,
          totalValue: -4000,
        },
      ],
      new Set(["house"]),
    );
    expect(result.total).toBe(-14000);
    expect(result.marks.payout).toEqual({
      value: -10000,
      cash: -10000,
      invested: 0,
      positionCount: 1,
    });
    expect(result.marks["excluded-loan"]?.value).toBe(-4000);
    expect(result.marks.mortgage).toBeUndefined();
  });
});

describe("countBridgeFxMissingItems", () => {
  it("counts holdings, excluded homes, and a standalone loan once each", () => {
    expect(
      countBridgeFxMissingItems({
        holdingFxMissingCount: 2,
        fxExcludedHomeIds: ["home-sek"],
        contributingHomeIds: [],
        accounts: [
          { id: "home-sek", linkedLoanAccountId: "mortgage" },
          { id: "mortgage", loanFxMissing: true },
          { id: "car-loan", loanFxMissing: true },
          { id: "eur-loan", loanFxMissing: false },
          { id: "old-loan", isActive: false, loanFxMissing: true },
        ],
      }),
    ).toBe(4);
  });

  it("ignores a foreign-currency loan linked to a hidden Sachwert on Free/self-host", () => {
    expect(
      countBridgeFxMissingItems({
        holdingFxMissingCount: 0,
        fxExcludedHomeIds: [],
        contributingHomeIds: [],
        hiddenIlliquidIds: ["hidden-home"],
        accounts: [
          { id: "hidden-home", linkedLoanAccountId: "fx-mortgage" },
          { id: "fx-mortgage", loanFxMissing: true },
          { id: "standalone-fx-loan", loanFxMissing: true },
        ],
      }),
    ).toBe(1);
  });

  it("lets a loan with no linked home set the count on its own", () => {
    expect(
      countBridgeFxMissingItems({
        holdingFxMissingCount: 0,
        fxExcludedHomeIds: [],
        contributingHomeIds: [],
        accounts: [{ id: "jpy-loan", loanFxMissing: true }],
      }),
    ).toBe(1);
  });

  it("says how many items are missing, in German and Russian", () => {
    const root = process.cwd();
    const read = (locale: string) =>
      JSON.parse(
        readFileSync(
          path.join(
            root,
            "lib/i18n/namespace-snippets",
            `budget-fleet-logbook-${locale}.json`,
          ),
          "utf8",
        ),
      ) as { bridge: { kpi: { fxMissingCount: string } } };
    const de = read("de").bridge.kpi.fxMissingCount;
    const ru = read("ru").bridge.kpi.fxMissingCount;
    expect(de).toContain("Kurs fehlt für # Posten");
    expect(de).not.toMatch(/\bSie\b/);
    expect(ru).toContain("Нет курса для # позиции");
    expect(ru).not.toMatch(/ты|тебе|твой/i);
  });

  it("does not count a loan already inside a contributing home", () => {
    expect(
      countBridgeFxMissingItems({
        holdingFxMissingCount: 0,
        fxExcludedHomeIds: [],
        contributingHomeIds: ["home"],
        accounts: [
          { id: "home", linkedLoanAccountId: "mortgage" },
          { id: "mortgage", loanFxMissing: true },
        ],
      }),
    ).toBe(0);
  });
});

describe("projectBridgeAccountCard", () => {
  it("uses the plural type name once a row consolidates more than one account", () => {
    const root = process.cwd();
    const snippet = JSON.parse(
      readFileSync(
        path.join(
          root,
          "lib/i18n/namespace-snippets/budget-fleet-logbook-de.json",
        ),
        "utf8",
      ),
    ) as {
      bridge: {
        kpi: {
          accountsTypeMany: Record<string, string>;
        };
      };
    };
    expect(snippet.bridge.kpi.accountsTypeMany.giro).toBe("Girokonten");
    expect(snippet.bridge.kpi.accountsTypeMany.card).toBe("Karten");
    expect(snippet.bridge.kpi.accountsTypeMany.depot).toBe("Depots");
    expect(snippet.bridge.kpi.accountsTypeMany.loan).toBe("Kredite");
    const labels = readFileSync(
      path.join(root, "lib/captain/bridge/bridge-page-labels-shared.ts"),
      "utf8",
    );
    expect(labels).toContain("kpi.accountsTypeMany.giro");
    const page = readBridgePageSources(root);
    expect(page).toContain("bridgeAccountSummaryLabel");
    expect(page).toContain("row.count");
  });

  it("adds accounts of one type into a single line", () => {
    const card = projectBridgeAccountCard(
      [
        row({
          accountType: "bank_cash",
          aisRemoteKind: "cash",
          totalValue: 100,
          positionCount: 1,
        }),
        row({
          accountType: "bank_cash",
          aisRemoteKind: "Cash",
          totalValue: 40,
          positionCount: 1,
        }),
        row({
          accountType: "bank_cash",
          aisRemoteKind: "savings",
          totalValue: 25,
          positionCount: 1,
        }),
        row({
          accountType: "bank_portfolio",
          totalValue: 1000,
          positionCount: 3,
        }),
        row({
          accountType: "btc_wallet",
          totalValue: 8,
          positionCount: 1,
        }),
        row({
          accountType: "btc_exchange",
          totalValue: 2,
          positionCount: 1,
        }),
        row({
          accountType: "other",
          aisRemoteKind: "loan",
          totalValue: -50,
          positionCount: 1,
        }),
        row({
          accountType: "other",
          aisRemoteKind: "membership",
          totalValue: -5,
          positionCount: 1,
        }),
        row({
          accountType: "home",
          totalValue: 400000,
          positionCount: 1,
        }),
        row({
          accountType: "bank_cash",
          isActive: false,
          totalValue: 9,
          positionCount: 1,
        }),
      ],
      labelFor,
    );

    expect(card?.groups.map((group) => group.id)).toEqual([
      "cash",
      "obligations",
      "investments",
    ]);
    expect(card?.groups[0]?.rows).toEqual([
      {
        id: "giro",
        accountType: "bank_cash",
        count: 2,
        value: 140,
        label: "giro:many",
      },
      {
        id: "savings",
        accountType: "bank_cash",
        count: 1,
        value: 25,
        label: "savings",
      },
    ]);
    expect(card?.groups[1]?.rows.map((item) => item.id)).toEqual(["loan"]);
    expect(card?.groups[2]?.rows).toMatchObject([
      { id: "depot", count: 1, value: 1000 },
      { id: "bitcoin", count: 2, value: 10 },
      { id: "membership", count: 1, value: -5 },
    ]);
    expect(card?.net).toBe(1120);
  });

  it("keeps the Portemonnaie row on designated wallets, not nameless Giro", () => {
    const wallet = row({
      id: "wallet",
      accountType: "bank_cash",
      isPortemonnaie: true,
      totalValue: 43,
      positionCount: 1,
    });
    const manualGiro = row({
      id: "manual-giro",
      accountType: "bank_cash",
      totalValue: 2722,
      positionCount: 1,
    });
    expect(bridgeDesignatedPortemonnaiePresent([wallet, manualGiro])).toBe(
      true,
    );
    expect(
      bridgeAccountSummaryId(manualGiro, { designatedPortemonnaie: true }),
    ).toBe("giro");
    expect(
      bridgeAccountSummaryId(
        { accountType: "bank_cash" },
        { designatedPortemonnaie: false },
      ),
    ).toBe("cashOnHand");

    const listed = projectBridgeAccountCard([wallet, manualGiro], labelFor);
    const listedById = new Map(
      listed?.groups.flatMap((group) =>
        group.rows.map((item) => [item.id, item] as const),
      ),
    );
    expect(listedById.get("cashOnHand")).toMatchObject({
      count: 1,
      value: 43,
    });
    expect(listedById.get("giro")).toMatchObject({ count: 1, value: 2722 });

    const marks = {
      wallet: { value: 43, cash: 43, invested: 0, positionCount: 1 },
      "manual-giro": { value: 2722, cash: 2722, invested: 0, positionCount: 1 },
    };
    for (const scope of ["unified", "household"] as const) {
      const card = projectBridgeAccountCard(
        [wallet, manualGiro],
        labelFor,
        scope,
        marks,
        { total: 2765 },
      );
      const byId = new Map(
        card?.groups.flatMap((group) =>
          group.rows.map((item) => [item.id, item.value] as const),
        ),
      );
      expect(byId.get("cashOnHand")).toBe(43);
      expect(byId.get("giro")).toBe(2722);
    }
  });

  it("sums two designated wallets and still leaves manual Giro off that row", () => {
    const rows = [
      row({
        id: "wallet-a",
        accountType: "bank_cash",
        isPortemonnaie: true,
        totalValue: 20,
        positionCount: 1,
      }),
      row({
        id: "wallet-b",
        accountType: "bank_cash",
        isPortemonnaie: true,
        totalValue: 23,
        positionCount: 1,
      }),
      row({
        id: "manual-giro",
        accountType: "bank_cash",
        totalValue: 500,
        positionCount: 1,
      }),
    ];
    const card = projectBridgeAccountCard(rows, labelFor);
    const byId = new Map(
      card?.groups.flatMap((group) =>
        group.rows.map((item) => [item.id, item] as const),
      ),
    );
    expect(byId.get("cashOnHand")).toMatchObject({ count: 2, value: 43 });
    expect(byId.get("giro")?.value).toBe(500);
  });

  it("keeps a zero or negative Portemonnaie off the Giro pile", () => {
    const manualGiro = row({
      id: "manual-giro",
      accountType: "bank_cash",
      totalValue: 100,
      positionCount: 1,
    });
    const zeroWallet = row({
      id: "wallet",
      accountType: "bank_cash",
      isPortemonnaie: true,
      totalValue: 0,
      positionCount: 0,
    });
    const listed = projectBridgeAccountCard([zeroWallet, manualGiro], labelFor);
    const listedById = new Map(
      listed?.groups.flatMap((group) =>
        group.rows.map((item) => [item.id, item.value] as const),
      ),
    );
    expect(listedById.get("cashOnHand")).toBe(0);
    expect(listedById.get("giro")).toBe(100);

    const negative = projectBridgeAccountCard(
      [
        row({
          id: "wallet",
          accountType: "bank_cash",
          isPortemonnaie: true,
          totalValue: -8,
          positionCount: 1,
        }),
        manualGiro,
      ],
      labelFor,
      "unified",
      {
        wallet: { value: -8, cash: -8, invested: 0, positionCount: 1 },
        "manual-giro": { value: 100, cash: 100, invested: 0, positionCount: 1 },
      },
      { total: 92 },
    );
    const negativeById = new Map(
      negative?.groups.flatMap((group) =>
        group.rows.map((item) => [item.id, item.value] as const),
      ),
    );
    expect(negativeById.get("cashOnHand")).toBe(-8);
    expect(negativeById.get("giro")).toBe(100);

    const zeroMark = projectBridgeAccountCard(
      [zeroWallet, manualGiro],
      labelFor,
      "unified",
      {
        wallet: { value: 0, cash: 0, invested: 0, positionCount: 1 },
        "manual-giro": { value: 100, cash: 100, invested: 0, positionCount: 1 },
      },
      { total: 100 },
    );
    const zeroById = new Map(
      zeroMark?.groups.flatMap((group) =>
        group.rows.map((item) => [item.id, item.value] as const),
      ),
    );
    expect(zeroById.get("cashOnHand")).toBe(0);
    expect(zeroById.get("giro")).toBe(100);

    const unmarked = projectBridgeAccountCard(
      [zeroWallet, manualGiro],
      labelFor,
      "unified",
      {
        "manual-giro": { value: 100, cash: 100, invested: 0, positionCount: 1 },
      },
      { total: 100 },
    );
    const unmarkedById = new Map(
      unmarked?.groups.flatMap((group) =>
        group.rows.map((item) => [item.id, item.value] as const),
      ),
    );
    expect(unmarkedById.has("cashOnHand")).toBe(false);
    expect(unmarkedById.get("giro")).toBe(100);
  });

  it("keeps bank and broker cash on Giro and only nameless cash as Bar", () => {
    const card = projectBridgeAccountCard(
      [
        row({
          accountType: "bank_cash",
          hasBankLink: true,
          totalValue: 10,
          positionCount: 1,
        }),
        row({
          accountType: "bank_cash",
          institutionName: "eToro",
          totalValue: 30,
          positionCount: 1,
        }),
        row({
          accountType: "bank_cash",
          ibanLast4: "1234",
          totalValue: 5,
          positionCount: 1,
        }),
        row({
          accountType: "bank_cash",
          totalValue: 0,
          positionCount: 0,
          actualsCount: 1,
          actualsNet: 80,
        }),
      ],
      labelFor,
    );
    expect(card?.groups[0]?.rows).toMatchObject([
      { id: "giro", count: 3, value: 45 },
      { id: "cashOnHand", count: 1, value: 80 },
    ]);
  });

  it("lists Portemonnaie last in Bargeld, not as a second section", () => {
    const rows = [
      row({
        id: "giro-1",
        accountType: "bank_cash",
        aisRemoteKind: "cash",
        totalValue: 100,
        positionCount: 1,
      }),
      row({
        id: "save-1",
        accountType: "bank_cash",
        aisRemoteKind: "savings",
        totalValue: 10,
        positionCount: 1,
      }),
      row({
        id: "card-1",
        accountType: "credit_card",
        totalValue: -40,
        positionCount: 1,
      }),
      row({
        id: "bar-1",
        accountType: "bank_cash",
        totalValue: 80,
        positionCount: 0,
        actualsCount: 1,
        actualsNet: 80,
      }),
      row({
        id: "wallet-1",
        accountType: "bank_cash",
        aisRemoteKind: "cash",
        institutionName: "Bar",
        ibanLast4: "1234",
        isPortemonnaie: true,
        totalValue: 25,
        positionCount: 0,
        actualsCount: 1,
        actualsNet: 25,
      }),
      row({
        id: "depot-1",
        accountType: "bank_portfolio",
        totalValue: 1000,
        positionCount: 1,
      }),
    ];
    const marks = {
      "giro-1": { value: 100, cash: 100, invested: 0, positionCount: 1 },
      "save-1": { value: 10, cash: 10, invested: 0, positionCount: 1 },
      "card-1": { value: -40, cash: -40, invested: 0, positionCount: 1 },
      "bar-1": { value: 80, cash: 80, invested: 0, positionCount: 1 },
      "wallet-1": { value: 25, cash: 25, invested: 0, positionCount: 0 },
      "depot-1": { value: 1000, cash: 5, invested: 995, positionCount: 1 },
    };
    expect(
      bridgeAccountSummaryId({
        accountType: "bank_cash",
        aisRemoteKind: "cash",
        institutionName: "Bar",
        ibanLast4: "1234",
        isPortemonnaie: true,
      }),
    ).toBe("cashOnHand");
    expect(
      bridgeAccountSummaryId({
        accountType: "bank_cash",
        aisRemoteKind: "cash",
        institutionName: "Bar",
        ibanLast4: "1234",
      }),
    ).toBe("giro");
    const listed = projectBridgeAccountCard(rows, labelFor);
    expect(listed?.groups.map((group) => group.id)).toEqual([
      "cash",
      "obligations",
      "investments",
    ]);
    expect(listed?.groups[0]?.rows.map((item) => item.id)).toEqual([
      "giro",
      "savings",
      "cashOnHand",
    ]);
    expect(listed?.groups[0]?.rows[0]).toMatchObject({
      id: "giro",
      count: 2,
      value: 180,
    });
    expect(listed?.groups[0]?.rows[2]).toMatchObject({
      id: "cashOnHand",
      count: 1,
      value: 25,
    });
    expect(listed?.groups[1]?.rows.map((item) => item.id)).toEqual(["card"]);

    const unified = projectBridgeAccountCard(rows, labelFor, "unified", marks, {
      total: 100 + 10 - 40 + 80 + 25 + 1000,
    });
    expect(unified?.groups.map((group) => group.id)).toEqual([
      "cash",
      "obligations",
      "investments",
    ]);
    expect(unified?.groups[0]?.rows.map((item) => item.id)).toEqual([
      "giro",
      "savings",
      "cashOnHand",
    ]);
    expect(unified?.groups[0]?.rows[0]).toMatchObject({
      id: "giro",
      count: 2,
      value: 180,
    });
    expect(unified?.groups[0]?.rows[2]).toMatchObject({
      id: "cashOnHand",
      count: 1,
      value: 25,
    });
    expect(unified?.groups[1]?.rows.map((item) => item.id)).toEqual(["card"]);
    expect(unified?.groups[2]?.rows.map((item) => item.id)).toEqual(["depot"]);

    const household = projectBridgeAccountCard(
      rows,
      labelFor,
      "household",
      marks,
      { total: 100 + 10 + 5 + 80 + 25 - 40 },
    );
    expect(household?.groups.map((group) => group.id)).toEqual([
      "cash",
      "obligations",
    ]);
    expect(household?.groups[0]?.rows.map((item) => item.id)).toEqual([
      "giro",
      "savings",
      "depot",
      "cashOnHand",
    ]);
    expect(household?.groups[0]?.rows[0]).toMatchObject({
      id: "giro",
      count: 2,
      value: 180,
    });
    expect(household?.groups[0]?.rows[3]).toMatchObject({
      id: "cashOnHand",
      count: 1,
      value: 25,
    });
    expect(household?.groups[1]?.rows.map((item) => item.id)).toEqual(["card"]);
  });

  it("follows app focus: household drops Anlagen, portfolio keeps only them", () => {
    const rows = [
      row({
        accountType: "bank_cash",
        aisRemoteKind: "cash",
        totalValue: 100,
        positionCount: 1,
      }),
      row({
        accountType: "other",
        aisRemoteKind: "loan",
        totalValue: -20,
        positionCount: 1,
      }),
      row({
        accountType: "bank_portfolio",
        totalValue: 400,
        positionCount: 2,
      }),
      row({
        accountType: "btc_wallet",
        totalValue: 15,
        positionCount: 1,
      }),
    ];
    const household = projectBridgeAccountCard(rows, labelFor, "household");
    expect(household?.groups.map((group) => group.id)).toEqual([
      "cash",
      "obligations",
    ]);
    expect(household?.net).toBe(80);
    const portfolio = projectBridgeAccountCard(rows, labelFor, "portfolio");
    expect(portfolio?.groups.map((group) => group.id)).toEqual(["investments"]);
    expect(portfolio?.net).toBe(415);
  });

  it("lists a household membership share instead of folding it into Sonstiges", () => {
    const rows = [
      row({
        id: "giro-1",
        accountType: "bank_cash",
        aisRemoteKind: "cash",
        totalValue: 1_000,
        positionCount: 1,
      }),
      row({
        id: "share-1",
        accountType: "membership",
        totalValue: 5_000,
        positionCount: 1,
      }),
    ];
    const marks = {
      "giro-1": { value: 1_000, cash: 1_000, invested: 0, positionCount: 1 },
      "share-1": { value: 5_000, cash: 5_000, invested: 0, positionCount: 1 },
    };
    const household = projectBridgeAccountCard(
      rows,
      labelFor,
      "household",
      marks,
      { total: 6_000 },
    );
    expect(household?.groups.map((group) => group.id)).toEqual(["cash"]);
    expect(household?.groups[0]?.rows.map((item) => item.id)).toEqual([
      "giro",
      "membership",
    ]);
    expect(household?.groups[0]?.rows.map((item) => item.value)).toEqual([
      1_000, 5_000,
    ]);
    expect(household?.net).toBe(6_000);
  });

  it("uses the live mark instead of the saved cent mark", () => {
    const card = projectBridgeAccountCard(
      [
        row({
          id: "giro-1",
          accountType: "bank_cash",
          aisRemoteKind: "cash",
          totalValue: 100,
          positionCount: 1,
        }),
        row({
          id: "depot-1",
          accountType: "bank_portfolio",
          totalValue: 1000,
          positionCount: 2,
        }),
        row({
          id: "bar-1",
          accountType: "bank_cash",
          totalValue: 0,
          positionCount: 0,
          actualsCount: 1,
          actualsNet: 80,
        }),
        row({
          id: "empty-1",
          accountType: "bank_cash",
          aisRemoteKind: "savings",
          totalValue: 50,
          positionCount: 0,
          actualsCount: 2,
          actualsNet: 50,
        }),
        row({
          id: "loan-1",
          accountType: "other",
          aisRemoteKind: "loan",
          totalValue: -20,
          positionCount: 0,
          actualsCount: 1,
          actualsNet: -20,
        }),
      ],
      labelFor,
      "unified",
      {
        "giro-1": { value: 100.47, positionCount: 1 },
        "depot-1": { value: 1000.2, positionCount: 2 },
        "empty-1": { value: 0, positionCount: 1 },
      },
    );
    expect(card?.groups[0]?.rows).toMatchObject([
      { id: "giro", value: 100.47 },
      { id: "savings", value: 0 },
      { id: "cashOnHand", value: 80 },
    ]);
    expect(card?.groups[1]?.rows).toMatchObject([{ id: "loan", value: -20 }]);
    expect(card?.groups[2]?.rows).toMatchObject([
      { id: "depot", value: 1000.2 },
    ]);
    expect(card?.net).toBeCloseTo(1160.67, 8);
  });

  it("builds cash and invested sleeves from the same rows as Vermögen", () => {
    expect(
      bridgeAccountLiveMarksFromRows([
        { accountId: "giro-1", assetClass: "cash", marketValue: 100.47 },
        { accountId: "depot-1", assetClass: "equity", marketValue: 1000 },
        { accountId: "depot-1", assetClass: "cash", marketValue: 5.2 },
        { accountId: "", assetClass: "cash", marketValue: 9 },
      ]),
    ).toEqual({
      "giro-1": {
        value: 100.47,
        cash: 100.47,
        invested: 0,
        btc: 0,
        xbt: 0,
        positionCount: 1,
      },
      "depot-1": {
        value: 1005.2,
        cash: 5.2,
        invested: 1000,
        btc: 0,
        xbt: 0,
        positionCount: 2,
      },
    });
  });

  it("keeps BTCB2 inside invested and out of the Bitcoin sleeve", () => {
    expect(
      bridgeAccountLiveMarksFromRows([
        {
          accountId: "depot-1",
          assetClass: "us_equity",
          symbol: "AAPL",
          marketValue: 700,
        },
        {
          accountId: "depot-1",
          assetClass: "bitcoin",
          symbol: "BTC",
          marketValue: 1000,
        },
        {
          accountId: "depot-1",
          assetClass: "bitcoin",
          symbol: "BTCB2",
          marketValue: 300,
        },
        {
          accountId: "depot-1",
          assetClass: "bitcoin",
          symbol: "XBT",
          marketValue: 50,
        },
      ]),
    ).toMatchObject({
      "depot-1": { invested: 2050, btc: 1050, xbt: 300 },
    });
  });

  it("makes Netto the scoped Vermögen total", () => {
    const rows = [
      row({
        id: "giro-1",
        accountType: "bank_cash",
        aisRemoteKind: "cash",
        totalValue: 90,
        positionCount: 1,
      }),
      row({
        id: "depot-1",
        accountType: "bank_portfolio",
        totalValue: 900,
        positionCount: 2,
      }),
      row({
        id: "bar-1",
        accountType: "bank_cash",
        totalValue: 0,
        positionCount: 0,
        actualsCount: 1,
        actualsNet: 80,
      }),
      row({
        id: "loan-1",
        accountType: "other",
        aisRemoteKind: "loan",
        totalValue: -20,
        positionCount: 0,
        actualsCount: 1,
        actualsNet: -20,
      }),
      row({
        id: "house-1",
        accountType: "home",
        totalValue: 400000,
        positionCount: 0,
      }),
    ];
    const marks = {
      "giro-1": { value: 100.47, cash: 100.47, invested: 0, positionCount: 1 },
      "depot-1": {
        value: 1005.2,
        cash: 5.2,
        invested: 1000,
        positionCount: 2,
      },
    };
    const illiquidNet = 250000;
    const unified = projectBridgeAccountCard(rows, labelFor, "unified", marks, {
      total: 100.47 + 1005.2 + illiquidNet,
      illiquidNet,
      illiquidCount: 1,
    });
    expect(unified?.groups.map((group) => group.id)).toEqual([
      "cash",
      "investments",
      "illiquid",
    ]);
    expect(unified?.groups[0]?.rows).toMatchObject([
      { id: "giro", value: 100.47 },
    ]);
    expect(unified?.groups[1]?.rows).toMatchObject([
      { id: "depot", value: 1005.2 },
    ]);
    expect(unified?.groups[2]?.rows).toMatchObject([
      { id: "illiquid", value: illiquidNet, count: 1 },
    ]);
    expect(unified?.net).toBeCloseTo(100.47 + 1005.2 + illiquidNet, 8);

    const household = projectBridgeAccountCard(
      rows,
      labelFor,
      "household",
      marks,
      { total: 100.47 + 5.2 },
    );
    expect(household?.groups.map((group) => group.id)).toEqual(["cash"]);
    expect(household?.groups[0]?.rows).toMatchObject([
      { id: "giro", value: 100.47 },
      { id: "depot", value: 5.2 },
    ]);
    expect(household?.net).toBeCloseTo(105.67, 8);

    const portfolio = projectBridgeAccountCard(
      rows,
      labelFor,
      "portfolio",
      marks,
      { total: 1000 },
    );
    expect(portfolio?.groups.map((group) => group.id)).toEqual(["investments"]);
    expect(portfolio?.groups[0]?.rows).toMatchObject([
      { id: "depot", value: 1000 },
    ]);
    expect(portfolio?.net).toBe(1000);
  });

  it("lists a payout loan under Finanzierung in Alles and Haushalt", () => {
    const rows = [
      row({
        id: "giro-1",
        accountType: "bank_cash",
        aisRemoteKind: "cash",
        totalValue: 100,
        positionCount: 1,
      }),
      row({
        id: "payout",
        accountType: "loan",
        totalValue: -10000,
      }),
    ];
    const marks = {
      "giro-1": { value: 100, cash: 100, invested: 0, positionCount: 1 },
      payout: { value: -10000, cash: -10000, invested: 0, positionCount: 1 },
    };
    const unified = projectBridgeAccountCard(rows, labelFor, "unified", marks, {
      total: 100 - 10000,
    });
    expect(unified?.groups.map((group) => group.id)).toEqual([
      "cash",
      "obligations",
    ]);
    expect(unified?.groups[1]?.rows).toMatchObject([
      { id: "loan", value: -10000, count: 1 },
    ]);
    expect(unified?.net).toBe(-9900);

    const household = projectBridgeAccountCard(
      rows,
      labelFor,
      "household",
      marks,
      { total: 100 - 10000 },
    );
    expect(household?.groups.map((group) => group.id)).toEqual([
      "cash",
      "obligations",
    ]);
    expect(household?.net).toBe(-9900);

    const portfolio = projectBridgeAccountCard(
      rows,
      labelFor,
      "portfolio",
      marks,
      { total: 0 },
    );
    expect(portfolio).toBeNull();
  });

  it("keeps a leftover on the existing Finanzierung group", () => {
    const rows = [
      row({
        id: "giro-1",
        accountType: "bank_cash",
        aisRemoteKind: "cash",
        totalValue: 100,
        positionCount: 1,
      }),
      row({
        id: "payout",
        accountType: "loan",
        totalValue: -10000,
      }),
    ];
    const marks = {
      "giro-1": { value: 100, cash: 100, invested: 0, positionCount: 1 },
      payout: { value: -10000, cash: -10000, invested: 0, positionCount: 1 },
    };
    const card = projectBridgeAccountCard(rows, labelFor, "unified", marks, {
      total: 100 - 10000 + 25,
    });
    expect(card?.groups.map((group) => group.id)).toEqual([
      "cash",
      "obligations",
    ]);
    expect(new Set(card?.groups.map((group) => group.id)).size).toBe(
      card?.groups.length,
    );
    expect(card?.groups[1]?.rows).toMatchObject([
      { id: "loan", value: -10000 },
      { id: "other", value: 25 },
    ]);
    expect(card?.net).toBe(-9875);
    expect(card?.groups[1]?.rows[1]).toMatchObject({ remainder: true });
  });

  it("adds strategy Endwert to the depot line and does not invent Sonstiges", () => {
    const rows = [
      row({
        id: "depot-1",
        accountType: "bank_portfolio",
        totalValue: 100,
        positionCount: 1,
      }),
    ];
    const marks = {
      "depot-1": { value: 100, cash: 0, invested: 100, positionCount: 1 },
    };
    const card = projectBridgeAccountCard(rows, labelFor, "unified", marks, {
      total: 140,
      statementSleeveNet: 40,
    });
    const flat = card?.groups.flatMap((group) => group.rows) ?? [];
    expect(flat.find((line) => line.id === "depot")).toMatchObject({
      value: 140,
    });
    expect(flat.find((line) => line.id === "other")).toBeUndefined();
  });

  it("moves a fresher quote onto the invested line so Netto stays the gold total", () => {
    const card = projectBridgeAccountCard(
      [
        row({
          id: "giro-1",
          accountType: "bank_cash",
          aisRemoteKind: "cash",
          totalValue: 100,
          positionCount: 1,
        }),
        row({
          id: "depot-1",
          accountType: "bank_portfolio",
          totalValue: 1000,
          positionCount: 1,
        }),
      ],
      labelFor,
      "unified",
      {
        "giro-1": { value: 100, cash: 100, invested: 0, positionCount: 1 },
        "depot-1": { value: 1000, cash: 0, invested: 1000, positionCount: 1 },
      },
      { total: 1100 },
    );
    const shifted = card ? shiftBridgeAccountCardToTotal(card, 1112.5) : null;
    expect(shifted?.groups[0]?.rows).toMatchObject([
      { id: "giro", value: 100 },
    ]);
    expect(shifted?.groups[1]?.rows).toMatchObject([
      { id: "depot", value: 1012.5 },
    ]);
    expect(shifted?.net).toBe(1112.5);
  });

  it("sums each Sachwerte type onto one line", () => {
    const card = projectBridgeAccountCard(
      [
        row({
          id: "giro-1",
          accountType: "bank_cash",
          aisRemoteKind: "cash",
          totalValue: 100,
          positionCount: 1,
        }),
      ],
      labelFor,
      "unified",
      {
        "giro-1": { value: 100, cash: 100, invested: 0, positionCount: 1 },
      },
      {
        total: 100 + 18000 + 4000 + 900,
        illiquidNet: 22900,
        illiquidLines: [
          { accountType: "home", value: 10000 },
          { accountType: "property", value: 8000 },
          { accountType: "vehicle", value: 4000 },
          { accountType: "valuable", value: 0 },
          { accountType: "valuable", value: 900, itemKind: "misc" },
        ],
      },
    );
    expect(card?.groups.find((group) => group.id === "illiquid")?.rows).toEqual(
      [
        {
          id: "illiquidHome",
          accountType: "home",
          count: 2,
          value: 18000,
          label: "illiquidHome:many",
        },
        {
          id: "illiquidVehicle",
          accountType: "vehicle",
          count: 1,
          value: 4000,
          label: "illiquidVehicle",
        },
        {
          id: "illiquidMisc",
          accountType: "misc",
          count: 1,
          value: 900,
          label: "illiquidMisc",
        },
      ],
    );
    expect(card?.net).toBe(100 + 22900);
  });

  it("keeps loans given on their own line", () => {
    const card = projectBridgeAccountCard(
      [],
      labelFor,
      "unified",
      {},
      { total: 1400, receivableNet: 1400, receivableCount: 2 },
    );
    expect(card?.groups.map((group) => group.id)).toEqual(["receivables"]);
    expect(card?.groups[0]?.rows).toEqual([
      {
        id: "receivable",
        accountType: "receivable",
        count: 2,
        value: 1400,
        label: "receivable:many",
      },
    ]);
    expect(card?.net).toBe(1400);
  });

  it("returns null when only Sachwerte are active", () => {
    expect(
      projectBridgeAccountCard(
        [row({ accountType: "vehicle", totalValue: 1000, positionCount: 1 })],
        labelFor,
      ),
    ).toBeNull();
  });
});

describe("Konten card with report funds and Strategien (2026-12-21)", () => {
  const depot = row({
    id: "depot-1",
    accountType: "bank_portfolio",
    totalValue: 5000,
    positionCount: 2,
  });
  const wallet = row({
    id: "wallet-1",
    accountType: "btc_wallet",
    totalValue: 1000,
    positionCount: 1,
  });
  // Depot marks hold SAP 3.000 and a report fund 2.000.
  const marks = {
    "depot-1": { value: 5000, cash: 0, invested: 5000, positionCount: 2 },
    "wallet-1": {
      value: 1000,
      cash: 0,
      invested: 1000,
      btc: 1000,
      positionCount: 1,
    },
  };

  it("Anlagen adds up to its hero without a Sonstiges line", () => {
    const card = projectBridgeAccountCard(
      [depot, wallet],
      labelFor,
      "portfolio",
      marks,
      {
        total: 6500,
        statementSleeveNet: 500,
        statementSleeveAccountIds: ["depot-1"],
      },
    );
    expect(card?.groups.map((group) => group.id)).toEqual(["investments"]);
    expect(card?.groups[0]?.rows).toMatchObject([
      { id: "depot", value: 5500, count: 1 },
      { id: "bitcoin", value: 1000, count: 1 },
    ]);
    expect(card?.net).toBe(6500);
  });

  it("keeps a remainder inside a group the focus shows", () => {
    // Anlagen shows only Anlagen. A gap must not open Finanzierung there.
    const card = projectBridgeAccountCard(
      [depot, wallet],
      labelFor,
      "portfolio",
      marks,
      { total: 5900 },
    );
    expect(card?.groups.map((group) => group.id)).toEqual(["investments"]);
    expect(card?.groups[0]?.rows.at(-1)).toMatchObject({
      id: "other",
      value: -100,
      remainder: true,
    });
    expect(card?.net).toBe(5900);

    const empty = projectBridgeAccountCard(
      [],
      labelFor,
      "portfolio",
      {},
      { total: 250 },
    );
    expect(empty?.groups.map((group) => group.id)).toEqual(["investments"]);
  });

  it("does not count a Depot twice when it also holds a Strategie", () => {
    const withIds = projectBridgeAccountCard(
      [depot],
      labelFor,
      "unified",
      { "depot-1": marks["depot-1"] },
      {
        total: 5500,
        statementSleeveNet: 500,
        statementSleeveAccountIds: ["depot-1"],
      },
    );
    expect(withIds?.groups[0]?.rows).toMatchObject([
      { id: "depot", value: 5500, count: 1 },
    ]);

    const withoutIds = projectBridgeAccountCard(
      [depot],
      labelFor,
      "unified",
      { "depot-1": marks["depot-1"] },
      { total: 5500, statementSleeveNet: 500 },
    );
    expect(withoutIds?.groups[0]?.rows).toMatchObject([
      { id: "depot", value: 5500, count: 1 },
    ]);
  });

  it("counts a Depot that holds only Strategien", () => {
    const strategiesOnly = row({
      id: "depot-2",
      accountType: "bank_portfolio",
      totalValue: 0,
      positionCount: 0,
    });
    const card = projectBridgeAccountCard(
      [depot, strategiesOnly],
      labelFor,
      "portfolio",
      { "depot-1": marks["depot-1"] },
      {
        total: 5800,
        statementSleeveNet: 800,
        statementSleeveAccountIds: ["depot-1", "depot-2"],
      },
    );
    expect(card?.groups[0]?.rows).toMatchObject([
      { id: "depot", value: 5800, count: 2 },
    ]);

    const noHoldings = projectBridgeAccountCard(
      [strategiesOnly],
      labelFor,
      "unified",
      {},
      {
        total: 800,
        statementSleeveNet: 800,
        statementSleeveAccountIds: ["depot-2"],
      },
    );
    expect(noHoldings?.groups.map((group) => group.id)).toEqual([
      "investments",
    ]);
    expect(noHoldings?.groups[0]?.rows).toEqual([
      {
        id: "depot",
        accountType: "bank_portfolio",
        count: 1,
        value: 800,
        label: "depot",
      },
    ]);
  });
});

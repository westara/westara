import { describe, expect, it } from "vitest";
import {
  BRIDGE_RECENT_ACTIVITY_LIMIT,
  BRIDGE_RECENT_ACTIVITY_LOGBOOK_TILE_CATEGORY,
  bridgeRecentActivityAvatarInitials,
  bridgeRecentActivityAvatarTitle,
  bridgeRecentActivityInitials,
  bridgeRecentActivityShowPersonPills,
  bridgeRecentActivityTileCategory,
  bridgeRecentBookingAmountText,
  bridgeTradeMark,
  buildBridgeRecentActivitySnapshot,
  formatBridgeRecentActivityWhisper,
  mapBridgeRecentActivityActual,
  mapBridgeRecentActivityLogbook,
  mixBridgeRecentActivityRows,
  resolveBridgeRecentActivityAccountName,
} from "@/lib/captain/bridge/bridge-recent-activity-shared";
import { BUDGET_ACCOUNT_TRANSFER_CATEGORY } from "@/lib/captain/budget/budget-categories-shared";
import { resolveBudgetCategoryIconKey } from "@/lib/captain/budget/budget-category-icons-shared";

function actual(partial: {
  id: string;
  date: string;
  payee?: string;
  category?: string;
  amount?: number;
  flow?: "income" | "expense";
  createdAt?: string;
  accountId?: string | null;
  accountName?: string | null;
  bankPayee?: string | null;
}) {
  return {
    id: partial.id,
    date: partial.date,
    createdAt: partial.createdAt ?? `${partial.date}T12:00:00.000Z`,
    payee: partial.payee ?? "REWE",
    category: partial.category ?? "Groceries",
    amount: partial.amount ?? 23.4,
    flow: partial.flow ?? ("expense" as const),
    accountId: partial.accountId ?? null,
    accountName: partial.accountName ?? null,
    bankPayee: partial.bankPayee ?? null,
  };
}

function logbook(partial: {
  id: string;
  transactionDate: string;
  transactionType?: string;
  symbol?: string;
  name?: string | null;
  amountEur?: number;
  notes?: string | null;
  accountId?: string | null;
  accountName?: string | null;
  quantity?: number | null;
  price?: number | null;
  currency?: string | null;
}) {
  return {
    id: partial.id,
    transactionDate: partial.transactionDate,
    transactionType: partial.transactionType ?? "buy",
    symbol: partial.symbol ?? "AMZN",
    name: partial.name ?? "Amazon",
    amountEur: partial.amountEur ?? -1500,
    notes: partial.notes ?? null,
    accountId: partial.accountId ?? null,
    accountName: partial.accountName ?? null,
    quantity: partial.quantity,
    price: partial.price,
    currency: partial.currency,
  };
}

describe("mapBridgeRecentActivityActual", () => {
  it("signs expenses out and income in", () => {
    expect(
      mapBridgeRecentActivityActual(actual({ id: "e", date: "2026-09-08" }))
        ?.amount,
    ).toBe(-23.4);
    expect(
      mapBridgeRecentActivityActual(
        actual({
          id: "i",
          date: "2026-09-08",
          flow: "income",
          amount: 448.25,
          payee: "Salary",
          category: "Salary — Full-time",
        }),
      )?.amount,
    ).toBe(448.25);
  });

  it("skips account transfers and zero amounts", () => {
    expect(
      mapBridgeRecentActivityActual(
        actual({
          id: "t",
          date: "2026-09-08",
          category: "Account transfer",
          amount: 200,
        }),
      ),
    ).toBeNull();
    expect(
      mapBridgeRecentActivityActual(
        actual({ id: "z", date: "2026-09-08", amount: 0 }),
      ),
    ).toBeNull();
  });

  it("keeps an ATM withdrawal filed as Kontotransfer", () => {
    const row = mapBridgeRecentActivityActual(
      actual({
        id: "atm",
        date: "2026-10-14",
        payee: "Bargeldautomat",
        bankPayee:
          "VR BANK EG Musterstadt CRS/Musterstadt/DE 14.10.2026/12:00 girocard GA 37040044/00",
        category: "Account transfer",
        amount: 20,
      }),
    );
    expect(row?.title).toBe("Bargeldautomat");
    expect(row?.detail).toBe("Account transfer");
    expect(row?.amount).toBe(-20);
  });

  it("lists the ATM ahead of later spend and still drops a person transfer", () => {
    const rows = mixBridgeRecentActivityRows(
      [
        actual({
          id: "atm",
          date: "2026-10-14",
          payee: "Bargeldautomat",
          category: "Account transfer",
          amount: 20,
          createdAt: "2026-10-14T18:00:00.000Z",
        }),
        actual({
          id: "rewe",
          date: "2026-10-14",
          payee: "REWE Markt",
          category: "Groceries",
          amount: 3.88,
          createdAt: "2026-10-14T17:00:00.000Z",
        }),
        actual({
          id: "person",
          date: "2026-10-14",
          payee: "Qzxv Person",
          category: "Account transfer",
          amount: 4,
          createdAt: "2026-10-14T16:00:00.000Z",
        }),
      ],
      [],
    );
    expect(rows.map((row) => row.title)).toEqual([
      "Bargeldautomat",
      "REWE Markt",
    ]);
  });

  it("falls back to category when payee is blank", () => {
    expect(
      mapBridgeRecentActivityActual(
        actual({ id: "p", date: "2026-09-08", payee: "  ", category: "Rent" }),
      )?.title,
    ).toBe("Rent");
  });

  it("resolves the Konto nickname from the id map and never a raw id", () => {
    const names = new Map([["acc-giro", "Giro Haushalt"]]);
    expect(
      mapBridgeRecentActivityActual(
        actual({
          id: "rewe",
          date: "2026-09-08",
          accountId: "acc-giro",
        }),
        names,
      )?.accountName,
    ).toBe("Giro Haushalt");
    expect(
      mapBridgeRecentActivityActual(
        actual({
          id: "missing",
          date: "2026-09-08",
          accountId: "acc-gone",
        }),
        names,
      )?.accountName,
    ).toBeNull();
    expect(
      mapBridgeRecentActivityActual(
        actual({
          id: "named",
          date: "2026-09-08",
          accountId: "acc-giro",
          accountName: "  Giro Max  ",
        }),
        names,
      )?.accountName,
    ).toBe("Giro Max");
  });

  it("uses the short Empfänger, not the remittance dump", () => {
    expect(
      mapBridgeRecentActivityActual(
        actual({
          id: "rewe",
          date: "2026-09-08",
          payee:
            "REWE Markt GmbH\nREWE SAGT DANKE. 40000001/Musterweg/Musterstadt Nord/D07.09.2026 um 12:00:00 Uhr",
          category: "Groceries",
        }),
      )?.title,
    ).toBe("REWE Markt");
    expect(
      mapBridgeRecentActivityActual(
        actual({
          id: "cafe",
          date: "2026-09-09",
          payee:
            "CAFE MUSTER\nMusterstrasse 1/MUSTERSTADT/DEU 08.09.2026 um 12:00:00 Uhr MUSTERTE/000001/ECTL",
          category: "Restaurants",
        }),
      )?.title,
    ).toBe("Cafe Muster");
  });
});

describe("mapBridgeRecentActivityLogbook", () => {
  it("keeps signed portfolio-base cash and prefers the ticker", () => {
    const row = mapBridgeRecentActivityLogbook(
      logbook({
        id: "l1",
        transactionDate: "2026-09-07",
        accountName: "Depot TR",
      }),
    );
    expect(row?.title).toBe("AMZN");
    expect(row?.detail).toBe("buy");
    expect(row?.amount).toBe(-1500);
    expect(row?.accountName).toBe("Depot TR");
  });

  it("keeps the stored symbol and shows the clean ticker", () => {
    const row = mapBridgeRecentActivityLogbook(
      logbook({
        id: "m",
        transactionDate: "2026-10-07",
        symbol: "MSTR.RTH",
        name: "STRATEGY INC",
        quantity: 10,
        price: 1763,
        currency: "EUR",
        amountEur: -17630,
        accountName: "eToro",
      }),
    );
    expect(row?.symbol).toBe("MSTR.RTH");
    expect(row?.title).toBe("MSTR.RTH");
    expect(row?.displayTicker).toBe("MSTR");
    expect(row?.displayName).toBe("Strategy");
    expect(row?.quantity).toBe(10);
    expect(row?.unitPrice).toBe(1763);
    expect(row?.tradeCurrency).toBe("EUR");
    expect(row?.accountName).toBe("eToro");
  });

  it("skips opening balances, splits, Holen snapshots, and zero cash", () => {
    expect(
      mapBridgeRecentActivityLogbook(
        logbook({
          id: "o",
          transactionDate: "2026-09-01",
          transactionType: "opening_balance",
        }),
      ),
    ).toBeNull();
    expect(
      mapBridgeRecentActivityLogbook(
        logbook({
          id: "s",
          transactionDate: "2026-09-01",
          transactionType: "stock_split",
          amountEur: 0,
        }),
      ),
    ).toBeNull();
    expect(
      mapBridgeRecentActivityLogbook(
        logbook({
          id: "z",
          transactionDate: "2026-09-01",
          amountEur: 0,
        }),
      ),
    ).toBeNull();
  });
});

describe("mixBridgeRecentActivityRows", () => {
  it("mixes books newest-first and caps the glance", () => {
    const rows = mixBridgeRecentActivityRows(
      [
        actual({ id: "a1", date: "2026-09-08" }),
        actual({ id: "a0", date: "2026-08-01" }),
      ],
      [
        logbook({ id: "l1", transactionDate: "2026-09-09", amountEur: -10 }),
        logbook({
          id: "l0",
          transactionDate: "2026-09-08",
          symbol: "BTC",
          amountEur: 50,
        }),
      ],
      3,
    );
    expect(rows.map((row) => row.id)).toEqual([
      "logbook:l1",
      "actuals:a1",
      "logbook:l0",
    ]);
    expect(rows).toHaveLength(3);
  });

  it("keeps identical bookings as separate rows", () => {
    const payee = "REWE MARKT GMBH 3301";
    const rows = mixBridgeRecentActivityRows(
      [
        actual({
          id: "a",
          date: "2026-09-08",
          payee,
          amount: 12.5,
          createdAt: "2026-09-08T12:00:00.000Z",
        }),
        actual({
          id: "b",
          date: "2026-09-08",
          payee,
          amount: 12.5,
          createdAt: "2026-09-08T12:00:00.000Z",
        }),
      ],
      [],
      5,
    );
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.sourceId).sort()).toEqual(["a", "b"]);
    expect(rows.every((row) => row.title === "REWE Markt")).toBe(true);
  });

  it("defaults to the glance cap", () => {
    const actuals = Array.from({ length: 8 }, (_, i) =>
      actual({
        id: `a${i}`,
        date: `2026-09-${String(i + 1).padStart(2, "0")}`,
      }),
    );
    expect(mixBridgeRecentActivityRows(actuals, []).length).toBe(
      BRIDGE_RECENT_ACTIVITY_LIMIT,
    );
  });
});

describe("bridgeTradeMark", () => {
  it("marks bitcoin BTC, separates Bitcoin XBT, and keeps distinct equity plates", () => {
    expect(bridgeTradeMark("BTC.CFD")).toMatchObject({
      tone: "btc",
      letters: "BTC",
      tint: "var(--captain-btc)",
    });
    expect(bridgeTradeMark("XBT")).toMatchObject({
      tone: "xbt",
      letters: "XBT",
      tint: "var(--captain-alloc-xbt)",
    });
    expect(bridgeTradeMark("BTCB2")).toMatchObject({
      tone: "xbt",
      letters: "XBT",
      tint: "var(--captain-alloc-xbt)",
    });
    const bkng = bridgeTradeMark("BKNG");
    const qcom = bridgeTradeMark("QCOM");
    expect(bkng).toMatchObject({ tone: "equity", letters: "BK" });
    expect(qcom).toMatchObject({ tone: "equity", letters: "QC" });
    expect(bkng.tint).not.toBe(qcom.tint);
    expect(bkng.tint).not.toContain("gold");
    expect(qcom.tint).not.toContain("crimson");
  });

  it("populates tradeExecutions without transfer_out / fee dust", () => {
    const snap = buildBridgeRecentActivitySnapshot({
      actuals: [],
      logbook: [
        {
          id: "t1",
          transactionDate: "2026-12-25",
          transactionType: "transfer_out",
          symbol: "XBT",
          name: "Bitcoin XBT",
          amountEur: -4.63,
        },
        {
          id: "t2",
          transactionDate: "2026-12-17",
          transactionType: "sell",
          symbol: "DN3",
          name: "Metaplanet",
          amountEur: 7500.86,
        },
        {
          id: "t3",
          transactionDate: "2026-12-16",
          transactionType: "buy",
          symbol: "AMZN",
          name: "Amazon",
          amountEur: -4200,
        },
      ],
    });
    expect(snap.trades.map((row) => row.sourceId)).toEqual(["t1", "t2", "t3"]);
    expect(snap.tradeExecutions?.map((row) => row.sourceId)).toEqual([
      "t2",
      "t3",
    ]);
  });
});

describe("bridgeRecentActivityTileCategory", () => {
  it("keeps Ist categories and maps logbook types onto Westara tiles", () => {
    expect(
      bridgeRecentActivityTileCategory({
        kind: "actuals",
        detail: "Groceries",
      }),
    ).toBe("Groceries");
    expect(
      bridgeRecentActivityTileCategory({ kind: "logbook", detail: "sell" }),
    ).toBe("Asset Sale Proceeds");
    expect(
      bridgeRecentActivityTileCategory({
        kind: "logbook",
        detail: "transfer_in",
      }),
    ).toBe(BUDGET_ACCOUNT_TRANSFER_CATEGORY);
    expect(
      bridgeRecentActivityTileCategory({
        kind: "logbook",
        detail: "transfer_out",
      }),
    ).toBe(BUDGET_ACCOUNT_TRANSFER_CATEGORY);
  });

  it("uses the Kontotransfer glyph for logbook transfers", () => {
    expect(
      resolveBudgetCategoryIconKey(
        BRIDGE_RECENT_ACTIVITY_LOGBOOK_TILE_CATEGORY.transfer_in,
      ),
    ).toBe("accountTransfer");
    expect(
      resolveBudgetCategoryIconKey(
        BRIDGE_RECENT_ACTIVITY_LOGBOOK_TILE_CATEGORY.transfer_out,
      ),
    ).toBe("accountTransfer");
    expect(
      resolveBudgetCategoryIconKey(
        BRIDGE_RECENT_ACTIVITY_LOGBOOK_TILE_CATEGORY.sell,
      ),
    ).toBe("assetSaleProceeds");
  });
});

describe("formatBridgeRecentActivityWhisper", () => {
  it("joins category then account and drops empty parts", () => {
    expect(
      formatBridgeRecentActivityWhisper("Lebensmittel", "Giro Haushalt"),
    ).toBe("Lebensmittel · Giro Haushalt");
    expect(formatBridgeRecentActivityWhisper("Lebensmittel", null)).toBe(
      "Lebensmittel",
    );
    expect(formatBridgeRecentActivityWhisper("", "Giro Haushalt")).toBe(
      "Giro Haushalt",
    );
    expect(formatBridgeRecentActivityWhisper("  ", null)).toBe("");
  });
});

describe("bridgeRecentActivity initials / avatar", () => {
  it("builds two-letter initials from a display name", () => {
    expect(bridgeRecentActivityInitials("Max Greta")).toBe("MG");
    expect(bridgeRecentActivityInitials("Ada")).toBe("AD");
    expect(bridgeRecentActivityInitials("  ")).toBe("");
  });

  it("prefers person initials, else account letters", () => {
    expect(
      bridgeRecentActivityAvatarInitials({
        personInitials: "MG",
        accountName: "Giro Haushalt",
      }),
    ).toBe("MG");
    expect(
      bridgeRecentActivityAvatarInitials({
        personInitials: null,
        accountName: "Giro Haushalt",
      }),
    ).toBe("GH");
    expect(
      bridgeRecentActivityAvatarInitials({
        personInitials: null,
        accountName: null,
      }),
    ).toBeNull();
  });

  it("titles the avatar with person · account", () => {
    expect(
      bridgeRecentActivityAvatarTitle({
        personLabel: "Mario",
        accountName: "Giro",
      }),
    ).toBe("Mario · Giro");
    expect(
      bridgeRecentActivityAvatarTitle({
        personLabel: null,
        accountName: "Giro",
      }),
    ).toBe("Giro");
  });

  it("maps person initials from the household member map", () => {
    const people = new Map([["u-1", { initials: "MG", label: "Mario" }]]);
    const row = mapBridgeRecentActivityActual(
      {
        ...actual({
          id: "p1",
          date: "2026-10-09",
          accountName: "Giro Haushalt",
        }),
        userId: "u-1",
      },
      undefined,
      null,
      people,
    );
    expect(row?.personInitials).toBe("MG");
    expect(row?.personLabel).toBe("Mario");
  });
});

describe("resolveBridgeRecentActivityAccountName", () => {
  it("prefers the row name and never returns a missing map hit as the id", () => {
    const names = new Map([["acc-1", "Giro Haushalt"]]);
    expect(
      resolveBridgeRecentActivityAccountName(
        { accountId: "acc-1", accountName: null },
        names,
      ),
    ).toBe("Giro Haushalt");
    expect(
      resolveBridgeRecentActivityAccountName({
        accountId: "acc-unknown",
        accountName: null,
      }),
    ).toBeNull();
    expect(
      resolveBridgeRecentActivityAccountName({
        accountId: "acc-1",
        accountName: "Sparbuch",
      }),
    ).toBe("Sparbuch");
  });
});

describe("buildBridgeRecentActivitySnapshot", () => {
  it("hides source links the mix did not use and keeps All without ?person=", () => {
    const snap = buildBridgeRecentActivitySnapshot({
      actuals: [actual({ id: "a1", date: "2026-09-08" })],
      logbook: [],
      personFilter: { kind: "all" },
    });
    expect(snap.hasActuals).toBe(true);
    expect(snap.hasLogbook).toBe(false);
    expect(snap.actualsHref).toBe(
      "/budget/spend?view=bookings#budget-transactions-inbox",
    );
    expect(snap.logbookHref).toBe("/log");
  });

  it("carries Konto names from the map onto mixed rows", () => {
    const snap = buildBridgeRecentActivitySnapshot({
      actuals: [
        actual({
          id: "a1",
          date: "2026-09-08",
          accountId: "acc-giro",
        }),
      ],
      logbook: [
        logbook({
          id: "l1",
          transactionDate: "2026-09-08",
          amountEur: -1,
          accountName: "Depot TR",
        }),
      ],
      accountNameById: new Map([["acc-giro", "Giro Haushalt"]]),
    });
    expect(snap.rows.find((row) => row.kind === "actuals")?.accountName).toBe(
      "Giro Haushalt",
    );
    expect(snap.rows.find((row) => row.kind === "logbook")?.accountName).toBe(
      "Depot TR",
    );
  });

  it("forwards Me / person onto the named links", () => {
    const me = buildBridgeRecentActivitySnapshot({
      actuals: [actual({ id: "a1", date: "2026-09-08" })],
      logbook: [
        logbook({ id: "l1", transactionDate: "2026-09-08", amountEur: -1 }),
      ],
      personFilter: { kind: "me" },
    });
    expect(me.actualsHref).toBe(
      "/budget/spend?view=bookings&person=me#budget-transactions-inbox",
    );
    expect(me.logbookHref).toBe("/log?person=me");
    expect(me.hasActuals).toBe(true);
    expect(me.hasLogbook).toBe(true);
  });

  it("keeps five bookings and six trades even when one kind is newer", () => {
    const snap = buildBridgeRecentActivitySnapshot({
      actuals: Array.from({ length: 6 }, (_, index) =>
        actual({
          id: `a${index}`,
          date: `2026-09-${String(20 - index).padStart(2, "0")}`,
        }),
      ),
      logbook: Array.from({ length: 7 }, (_, index) =>
        logbook({
          id: `l${index}`,
          transactionDate: `2026-08-${String(20 - index).padStart(2, "0")}`,
          amountEur: -1,
        }),
      ),
    });
    expect(snap.rows.filter((row) => row.kind === "logbook")).toHaveLength(0);
    expect(snap.bookings).toHaveLength(5);
    expect(snap.trades).toHaveLength(6);
    expect(snap.bookings.every((row) => row.kind === "actuals")).toBe(true);
    expect(snap.trades.every((row) => row.kind === "logbook")).toBe(true);
  });

  it("deep-links each glance row to the source booking", () => {
    const snap = buildBridgeRecentActivitySnapshot({
      actuals: [actual({ id: "a1", date: "2026-09-08" })],
      logbook: [
        logbook({
          id: "l1",
          transactionDate: "2026-09-08",
          amountEur: -1,
          accountId: "acc-1",
          symbol: "AMZN",
        }),
      ],
      personFilter: { kind: "me" },
    });
    expect(snap.rows.find((row) => row.kind === "actuals")?.href).toBe(
      "/budget/spend?year=2026&month=9&tx=a1&person=me",
    );
    expect(snap.rows.find((row) => row.kind === "logbook")?.href).toBe(
      "/log?transaction=l1&accounts=acc-1&query=AMZN&years=2026&person=me",
    );
  });

  it("shows person pills only on Alle when more than one member exists", () => {
    expect(
      bridgeRecentActivityShowPersonPills({
        personFilter: { kind: "all" },
        memberCount: 2,
      }),
    ).toBe(true);
    expect(bridgeRecentActivityShowPersonPills({ memberCount: 2 })).toBe(true);
    expect(
      bridgeRecentActivityShowPersonPills({
        personFilter: { kind: "all" },
        memberCount: 1,
      }),
    ).toBe(false);
    expect(
      bridgeRecentActivityShowPersonPills({
        personFilter: { kind: "me" },
        memberCount: 3,
      }),
    ).toBe(false);
    expect(
      bridgeRecentActivityShowPersonPills({
        personFilter: {
          kind: "person",
          userId: "00000000-0000-4000-8000-000000000002",
        },
        memberCount: 3,
      }),
    ).toBe(false);

    const people = new Map([
      ["u-1", { initials: "MG", label: "Max Greta" }],
      ["u-2", { initials: "AB", label: "Ada Beispiel" }],
    ]);
    const alle = buildBridgeRecentActivitySnapshot({
      actuals: [
        {
          ...actual({ id: "a1", date: "2026-09-08" }),
          userId: "u-1",
        },
      ],
      logbook: [],
      personFilter: { kind: "all" },
      personByUserId: people,
      householdMemberCount: 2,
    });
    expect(alle.showPersonPills).toBe(true);
    expect(alle.bookings[0]?.personInitials).toBe("MG");
    expect(alle.bookings[0]?.personLabel).toBe("Max Greta");

    const me = buildBridgeRecentActivitySnapshot({
      actuals: [actual({ id: "a1", date: "2026-09-08" })],
      logbook: [],
      personFilter: { kind: "me" },
      personByUserId: people,
      householdMemberCount: 2,
    });
    expect(me.showPersonPills).toBe(false);

    const solo = buildBridgeRecentActivitySnapshot({
      actuals: [actual({ id: "a1", date: "2026-09-08" })],
      logbook: [],
      personFilter: { kind: "all" },
      householdMemberCount: 1,
    });
    expect(solo.showPersonPills).toBe(false);
  });
});

describe("bridgeRecentBookingAmountText", () => {
  it("puts a narrow no-break space next to the euro sign", () => {
    expect(bridgeRecentBookingAmountText("−12,50\u00A0€")).toBe(
      "−12,50\u202F€",
    );
    expect(bridgeRecentBookingAmountText("€\u00A012.50")).toBe("€\u202F12.50");
    expect(bridgeRecentBookingAmountText("12,50 €")).toBe("12,50 €");
  });
});

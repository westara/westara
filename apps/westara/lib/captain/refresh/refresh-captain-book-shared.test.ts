import { describe, expect, it } from "vitest";

import {
  barRefreshActionTitle,
  barRefreshBookScopeHint,
  barRefreshClickComposes,
  buildRefreshBookDueSnapshot,
  collectRefreshBookConnections,
  countFreshRefreshBookConnections,
  countLiveRefreshBookConnections,
  isCaptainOverviewPath,
  isRefreshBookCollectedRail,
  isRefreshBookConnectionDue,
  isRefreshBookSnapshotFresh,
  planRefreshCaptainBook,
  REFRESH_BOOK_COLLECTED_RAILS,
  REFRESH_BOOK_TTL_MS,
  type RefreshBookConnection,
  refreshBookAisFixture,
  refreshBookDueView,
  refreshBookPersonKey,
  refreshBookPersonKeyFromSearch,
  selectDueRefreshBookConnections,
  selectExplicitRefreshBookConnections,
  shouldOfferRefreshBookCommand,
} from "@/lib/captain/refresh/refresh-captain-book-shared";

const NOW = new Date("2026-09-01T12:00:00.000Z");

function hoursAgo(hours: number): string {
  return new Date(NOW.getTime() - hours * 60 * 60 * 1000).toISOString();
}

function minutesAgo(minutes: number): string {
  return new Date(NOW.getTime() - minutes * 60 * 1000).toISOString();
}

describe("refresh-captain-book due stamp", () => {
  it("treats null, empty, and invalid lastSyncedAt as due", () => {
    expect(isRefreshBookConnectionDue(null, REFRESH_BOOK_TTL_MS.ais, NOW)).toBe(
      true,
    );
    expect(isRefreshBookConnectionDue("", REFRESH_BOOK_TTL_MS.ais, NOW)).toBe(
      true,
    );
    expect(
      isRefreshBookConnectionDue("not-a-date", REFRESH_BOOK_TTL_MS.ais, NOW),
    ).toBe(true);
  });

  it("uses lastSyncedAt as last successful Holen — not last attempt", () => {
    expect(
      isRefreshBookConnectionDue(hoursAgo(5), REFRESH_BOOK_TTL_MS.ais, NOW),
    ).toBe(false);
    expect(
      isRefreshBookConnectionDue(hoursAgo(6.01), REFRESH_BOOK_TTL_MS.ais, NOW),
    ).toBe(true);
  });

  it("uses 6h for AIS, eToro, and WealthAPI; 15m for BTC watch", () => {
    expect(REFRESH_BOOK_TTL_MS.ais).toBe(6 * 60 * 60 * 1000);
    expect(REFRESH_BOOK_TTL_MS.etoro).toBe(REFRESH_BOOK_TTL_MS.ais);
    expect(REFRESH_BOOK_TTL_MS.wealthapi).toBe(REFRESH_BOOK_TTL_MS.ais);
    expect(REFRESH_BOOK_TTL_MS.ibkr).toBe(REFRESH_BOOK_TTL_MS.ais);
    expect(REFRESH_BOOK_TTL_MS.btcWatch).toBe(15 * 60 * 1000);
    expect(
      isRefreshBookConnectionDue(
        minutesAgo(14),
        REFRESH_BOOK_TTL_MS.btcWatch,
        NOW,
      ),
    ).toBe(false);
    expect(
      isRefreshBookConnectionDue(
        minutesAgo(16),
        REFRESH_BOOK_TTL_MS.btcWatch,
        NOW,
      ),
    ).toBe(true);
  });
});

describe("header bar compose", () => {
  it("still recognises Übersicht, and the header click composes on every route", () => {
    expect(isCaptainOverviewPath("/bridge")).toBe(true);
    expect(isCaptainOverviewPath("/bridge?setup=1")).toBe(true);
    expect(isCaptainOverviewPath("/")).toBe(true);
    expect(isCaptainOverviewPath("/fleet")).toBe(false);
    expect(isCaptainOverviewPath("/budget")).toBe(false);
    expect(isCaptainOverviewPath("/log")).toBe(false);
    expect(barRefreshClickComposes("/bridge")).toBe(true);
    expect(barRefreshClickComposes("/fleet")).toBe(true);
    expect(barRefreshClickComposes("/budget")).toBe(true);
  });

  it("uses the book title whenever the click composes", () => {
    expect(
      barRefreshActionTitle({
        compose: true,
        refreshing: false,
        pricesTitle: "Refresh prices",
        bookTitle: "Refresh prices and accounts",
        refreshingLabel: "Refreshing prices and accounts…",
      }),
    ).toBe("Refresh prices and accounts");
    expect(
      barRefreshActionTitle({
        compose: false,
        refreshing: false,
        pricesTitle: "Refresh prices",
        bookTitle: "Refresh prices and accounts",
        refreshingLabel: "Refreshing prices and accounts…",
      }),
    ).toBe("Refresh prices");
  });
});

describe("barRefreshBookScopeHint", () => {
  const withIbkr = "Prices, … (eToro, IBKR, and others)";
  const withoutIbkr = "Prices, … (eToro and others)";

  it("names IBKR only when IBKR connect is effectively on", () => {
    expect(
      barRefreshBookScopeHint({
        ibkrConnectOffered: true,
        withIbkr,
        withoutIbkr,
      }),
    ).toBe(withIbkr);
    expect(
      barRefreshBookScopeHint({
        ibkrConnectOffered: false,
        withIbkr,
        withoutIbkr,
      }),
    ).toBe(withoutIbkr);
  });
});

describe("refreshBookPersonKey", () => {
  it("maps missing and all to all; me and uuid stay scoped", () => {
    expect(refreshBookPersonKey(null)).toBe("all");
    expect(refreshBookPersonKey("all")).toBe("all");
    expect(refreshBookPersonKey("me")).toBe("me");
    expect(refreshBookPersonKey("aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee")).toBe(
      "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
    );
  });

  it("reads ?person= from the page search (All omits the param)", () => {
    expect(refreshBookPersonKeyFromSearch(null)).toBe("all");
    expect(refreshBookPersonKeyFromSearch("")).toBe("all");
    expect(refreshBookPersonKeyFromSearch("?year=2026")).toBe("all");
    expect(refreshBookPersonKeyFromSearch("?person=me")).toBe("me");
    expect(refreshBookPersonKeyFromSearch("person=all&x=1")).toBe("all");
  });
});

describe("collectRefreshBookConnections + plan", () => {
  it("Holen-enables mapped AIS remotes and skips a fresh stamp", () => {
    const connections = collectRefreshBookConnections(
      {
        ais: {
          connections: [
            refreshBookAisFixture({
              id: "giro",
              lastSyncedAt: hoursAgo(2),
            }),
          ],
          syncProviders: ["finapi"],
        },
      },
      NOW,
    );
    expect(connections).toEqual([
      expect.objectContaining({
        id: "giro",
        rail: "ais",
        live: true,
        holenEnabled: true,
      }),
    ]);
    const plan = planRefreshCaptainBook({
      hasFleetData: true,
      connections,
      now: NOW,
    });
    expect(plan.runPrices).toBe(true);
    expect(plan.due).toEqual([]);
    expect(plan.skippedFresh).toBe(1);
    expect(plan.nothingToDo).toBe(false);
  });

  it("selects due AIS when lastSyncedAt is older than 6h", () => {
    const connections = collectRefreshBookConnections(
      {
        ais: {
          connections: [
            refreshBookAisFixture({
              id: "giro",
              lastSyncedAt: hoursAgo(7),
            }),
            refreshBookAisFixture({
              id: "depot",
              accountId: "depot-1",
              remoteKind: "depot",
              lastSyncedAt: hoursAgo(1),
            }),
          ],
          syncProviders: ["finapi"],
        },
      },
      NOW,
    );
    const due = selectDueRefreshBookConnections(connections, NOW);
    expect(due.map((row) => row.id)).toEqual(["giro"]);
    expect(countFreshRefreshBookConnections(connections, NOW)).toBe(1);
  });

  it("does not Holen when the AIS provider is paused", () => {
    const connections = collectRefreshBookConnections(
      {
        ais: {
          connections: [
            refreshBookAisFixture({
              id: "giro",
              lastSyncedAt: null,
            }),
          ],
          syncProviders: ["banksapi"],
        },
      },
      NOW,
    );
    expect(connections[0]?.holenEnabled).toBe(false);
    expect(selectDueRefreshBookConnections(connections, NOW)).toEqual([]);
  });

  it("cash-only: skip prices, Holen due AIS", () => {
    const connections = collectRefreshBookConnections(
      {
        ais: {
          connections: [
            refreshBookAisFixture({
              id: "giro",
              lastSyncedAt: null,
            }),
          ],
          syncProviders: ["finapi"],
        },
      },
      NOW,
    );
    const plan = planRefreshCaptainBook({
      hasFleetData: false,
      connections,
      now: NOW,
    });
    expect(plan.runPrices).toBe(false);
    expect(plan.due.map((row) => row.id)).toEqual(["giro"]);
    expect(plan.nothingToDo).toBe(false);
  });

  it("cash-only with fresh AIS is nothingToDo", () => {
    const connections = collectRefreshBookConnections(
      {
        ais: {
          connections: [
            refreshBookAisFixture({
              id: "giro",
              lastSyncedAt: hoursAgo(1),
            }),
          ],
          syncProviders: ["finapi"],
        },
      },
      NOW,
    );
    const plan = planRefreshCaptainBook({
      hasFleetData: false,
      connections,
      now: NOW,
    });
    expect(plan.nothingToDo).toBe(true);
    expect(plan.liveCount).toBe(1);
  });

  it("includes live eToro and WealthAPI; skips disconnected", () => {
    const connections = collectRefreshBookConnections(
      {
        etoro: {
          syncEnabled: true,
          connections: [
            {
              id: "et-1",
              accountId: "a",
              cashShell: false,
              childKind: null,
              username: "x",
              cidLast4: "1234",
              status: "active",
              lastSyncedAt: hoursAgo(8),
              lastError: null,
              lastImported: 1,
              lastSkipCfd: null,
              lastSkipCopy: null,
              lastSkipLeverage: null,
              lastSkipUnmapped: null,
              openQtyGap: false,
              createdAt: hoursAgo(10),
              updatedAt: hoursAgo(8),
            },
            {
              id: "et-off",
              accountId: "b",
              cashShell: false,
              childKind: null,
              username: null,
              cidLast4: "0000",
              status: "disconnected",
              lastSyncedAt: null,
              lastError: null,
              lastImported: null,
              lastSkipCfd: null,
              lastSkipCopy: null,
              lastSkipLeverage: null,
              lastSkipUnmapped: null,
              openQtyGap: false,
              createdAt: hoursAgo(10),
              updatedAt: hoursAgo(8),
            },
          ],
        },
        wealthapi: {
          syncEnabled: false,
          connections: [
            {
              id: "wa-1",
              accountId: "c",
              cashShell: false,
              brandLabel: "ING",
              bankSlug: "ing",
              status: "active",
              lastSyncedAt: null,
              lastError: null,
              lastImported: null,
              lastSkipUnmapped: null,
              openQtyGap: false,
              createdAt: hoursAgo(10),
              updatedAt: hoursAgo(8),
            },
          ],
        },
      },
      NOW,
    );
    expect(connections.map((row) => row.id)).toEqual(["et-1", "wa-1"]);
    const due = selectDueRefreshBookConnections(connections, NOW);
    expect(due.map((row) => row.id)).toEqual(["et-1"]);
    expect(connections.find((row) => row.id === "wa-1")?.holenEnabled).toBe(
      false,
    );
  });

  it("does not treat a failed rail payload as connections", () => {
    expect(
      collectRefreshBookConnections(
        { ais: null, etoro: null, wealthapi: null, ibkr: null },
        NOW,
      ),
    ).toEqual([]);
  });

  it("explicit click fetches fresh direct brokers and leaves a fresh bank", () => {
    const connections = collectRefreshBookConnections(
      {
        ais: {
          connections: [
            refreshBookAisFixture({
              id: "giro",
              lastSyncedAt: hoursAgo(1),
            }),
          ],
          syncProviders: ["finapi"],
        },
        etoro: {
          syncEnabled: true,
          connections: [
            {
              id: "et-fresh",
              accountId: "a",
              cashShell: false,
              childKind: null,
              username: "x",
              cidLast4: "1234",
              status: "active",
              lastSyncedAt: hoursAgo(1),
              lastError: null,
              lastImported: 1,
              lastSkipCfd: null,
              lastSkipCopy: null,
              lastSkipLeverage: null,
              lastSkipUnmapped: null,
              openQtyGap: false,
              createdAt: hoursAgo(10),
              updatedAt: hoursAgo(1),
            },
          ],
        },
        ibkr: {
          syncEnabled: true,
          connections: [
            {
              id: "ib-fresh",
              accountId: "d",
              cashShell: false,
              accountLast4: "1234",
              queryId: "q",
              status: "active",
              lastSyncedAt: hoursAgo(1),
              lastError: null,
              lastImported: 0,
              lastSkipOptions: null,
              lastSkipFutures: null,
              lastSkipShorts: null,
              lastSkipUnmapped: null,
              openQtyGap: false,
              createdAt: hoursAgo(10),
              updatedAt: hoursAgo(1),
            },
          ],
        },
      },
      NOW,
    );
    expect(selectDueRefreshBookConnections(connections, NOW)).toEqual([]);
    expect(
      selectExplicitRefreshBookConnections(connections, NOW).map(
        (row) => row.id,
      ),
    ).toEqual(["et-fresh", "ib-fresh"]);
    const plan = planRefreshCaptainBook({
      hasFleetData: true,
      connections,
      now: NOW,
      explicitBrokers: true,
    });
    expect(plan.due.map((row) => row.id)).toEqual(["et-fresh", "ib-fresh"]);
    expect(plan.runPrices).toBe(true);
  });

  it("never puts BTC watch in the collected or due set", () => {
    expect(REFRESH_BOOK_COLLECTED_RAILS).toEqual([
      "ais",
      "etoro",
      "wealthapi",
      "ibkr",
    ]);
    expect(isRefreshBookCollectedRail("btcWatch")).toBe(false);
    const collected = collectRefreshBookConnections(
      {
        ais: {
          connections: [
            refreshBookAisFixture({
              id: "giro",
              lastSyncedAt: hoursAgo(8),
            }),
          ],
          syncProviders: ["finapi"],
        },
      },
      NOW,
    );
    expect(collected.every((row) => row.rail !== "btcWatch")).toBe(true);

    const injected: RefreshBookConnection = {
      id: "btc-1",
      rail: "btcWatch",
      lastSyncedAt: null,
      live: true,
      holenEnabled: true,
    };
    const mixed = [...collected, injected];
    expect(
      selectDueRefreshBookConnections(mixed, NOW).map((row) => row.id),
    ).toEqual(["giro"]);
    expect(countLiveRefreshBookConnections(mixed)).toBe(1);
    const plan = planRefreshCaptainBook({
      hasFleetData: true,
      connections: mixed,
      now: NOW,
    });
    expect(plan.due.map((row) => row.id)).toEqual(["giro"]);
    expect(plan.due.some((row) => row.rail === "btcWatch")).toBe(false);
  });
});

describe("shouldOfferRefreshBookCommand + snapshot", () => {
  it("offers on first paint (unknown) even with empty fleet", () => {
    expect(
      shouldOfferRefreshBookCommand({
        hasFleetData: false,
        snapshotStatus: "unknown",
        liveCount: 0,
      }),
    ).toBe(true);
  });

  it("hides when ready, empty fleet, and no live connections", () => {
    expect(
      shouldOfferRefreshBookCommand({
        hasFleetData: false,
        snapshotStatus: "ready",
        liveCount: 0,
      }),
    ).toBe(false);
  });

  it("offers cash-only when a live connection exists", () => {
    expect(
      shouldOfferRefreshBookCommand({
        hasFleetData: false,
        snapshotStatus: "ready",
        liveCount: 1,
      }),
    ).toBe(true);
  });

  it("Suche smoke: cash-only due Holen vs fully-fresh Bereits aktuell vs hide", () => {
    const dueAis = collectRefreshBookConnections(
      {
        ais: {
          connections: [
            refreshBookAisFixture({
              id: "giro",
              lastSyncedAt: hoursAgo(8),
            }),
          ],
          syncProviders: ["finapi"],
        },
      },
      NOW,
    );
    expect(
      shouldOfferRefreshBookCommand({
        hasFleetData: false,
        snapshotStatus: "ready",
        liveCount: countLiveRefreshBookConnections(dueAis),
      }),
    ).toBe(true);
    const cashOnly = planRefreshCaptainBook({
      hasFleetData: false,
      connections: dueAis,
      now: NOW,
    });
    expect(cashOnly.nothingToDo).toBe(false);
    expect(cashOnly.due.map((row) => row.id)).toEqual(["giro"]);

    const freshAis = collectRefreshBookConnections(
      {
        ais: {
          connections: [
            refreshBookAisFixture({
              id: "giro",
              lastSyncedAt: hoursAgo(1),
            }),
          ],
          syncProviders: ["finapi"],
        },
      },
      NOW,
    );
    expect(
      shouldOfferRefreshBookCommand({
        hasFleetData: false,
        snapshotStatus: "ready",
        liveCount: countLiveRefreshBookConnections(freshAis),
      }),
    ).toBe(true);
    const fullyFresh = planRefreshCaptainBook({
      hasFleetData: false,
      connections: freshAis,
      now: NOW,
    });
    expect(fullyFresh.nothingToDo).toBe(true);
    expect(fullyFresh.due).toEqual([]);

    expect(
      shouldOfferRefreshBookCommand({
        hasFleetData: false,
        snapshotStatus: "ready",
        liveCount: 0,
      }),
    ).toBe(false);
  });

  it("treats person mismatch as unknown; 60s freshness is visibility only", () => {
    const snapshot = buildRefreshBookDueSnapshot({
      personKey: "me",
      connections: [],
      fetchedAt: NOW.getTime() - 10_000,
      now: NOW,
    });
    expect(refreshBookDueView(snapshot, "all").status).toBe("unknown");
    expect(refreshBookDueView(snapshot, "me").status).toBe("ready");
    expect(isRefreshBookSnapshotFresh(snapshot, "me", NOW.getTime())).toBe(
      true,
    );
    expect(
      isRefreshBookSnapshotFresh(snapshot, "me", NOW.getTime() + 61_000),
    ).toBe(false);
  });
});

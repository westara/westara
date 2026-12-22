import { describe, expect, it } from "vitest";

import {
  buildDataStatusRows,
  classifyBank,
  classifyChain,
  classifyFx,
  classifyPriceFeed,
  DATENSTAND_BANK_MAX_AGE_MS,
  DATENSTAND_CHAIN_MAX_AGE_MS,
  DATENSTAND_DOWN_AFTER_MS,
  type DataStatusSnapshot,
  EMPTY_DATA_STATUS_SNAPSHOT,
  toBankStatusInputs,
} from "./data-status-shared";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** Wednesday 13:00 Berlin: the EU session is open. */
const OPEN = Date.parse("2026-12-09T12:00:00Z");
/** Saturday: no equity session. */
const CLOSED = Date.parse("2026-12-12T12:00:00Z");

const ago = (now: number, ms: number) => new Date(now - ms).toISOString();

describe("classifyPriceFeed", () => {
  const equities = (now: number, ageMs: number | null) =>
    classifyPriceFeed({
      kind: "equities",
      newestFetchedAt: ageMs == null ? null : ago(now, ageMs),
      now,
    }).state;

  it("is noPrice when nothing was ever fetched", () => {
    expect(equities(OPEN, null)).toBe("noPrice");
  });

  it("session open: live up to 30 min, delayed to 2 h, down past 2 h", () => {
    expect(equities(OPEN, 30 * MIN)).toBe("live");
    expect(equities(OPEN, 30 * MIN + 1000)).toBe("delayed");
    expect(equities(OPEN, DATENSTAND_DOWN_AFTER_MS)).toBe("delayed");
    expect(equities(OPEN, DATENSTAND_DOWN_AFTER_MS + 1000)).toBe("down");
  });

  it("session closed: delayed, never live and never down", () => {
    expect(equities(CLOSED, 5 * MIN)).toBe("delayed");
    expect(equities(CLOSED, 50 * HOUR)).toBe("delayed");
  });

  it("Bitcoin BTC price is always expected to run", () => {
    const btc = (ageMs: number) =>
      classifyPriceFeed({
        kind: "bitcoin",
        newestFetchedAt: ago(CLOSED, ageMs),
        now: CLOSED,
      }).state;
    expect(btc(10 * MIN)).toBe("live");
    expect(btc(30 * MIN + 1000)).toBe("delayed");
    expect(btc(DATENSTAND_DOWN_AFTER_MS)).toBe("delayed");
    expect(btc(DATENSTAND_DOWN_AFTER_MS + 1000)).toBe("down");
  });
});

describe("classifyFx", () => {
  const fxState = (daysOld: number | null) =>
    classifyFx({
      fx:
        daysOld == null
          ? null
          : {
              fetchedAt: ago(CLOSED, daysOld * DAY),
              asOfDate: new Date(CLOSED - daysOld * DAY)
                .toISOString()
                .slice(0, 10),
            },
      now: CLOSED,
    });

  it("no row reads noPrice", () => {
    expect(fxState(null).state).toBe("noPrice");
  });

  it("boundaries at 4 and 10 calendar days", () => {
    expect(fxState(0).state).toBe("live");
    expect(fxState(4).state).toBe("live");
    expect(fxState(5).state).toBe("delayed");
    expect(fxState(10).state).toBe("delayed");
    expect(fxState(11).state).toBe("down");
  });

  it("carries the reference date", () => {
    expect(fxState(1).referenceDate).toBe("2026-12-11");
  });
});

describe("classifyChain", () => {
  const chain = (
    connections: { status: string; ageMs: number | null }[],
    now = OPEN,
  ) =>
    classifyChain({
      now,
      connections: connections.map((c) => ({
        status: c.status,
        lastSuccessSyncedAt: c.ageMs == null ? null : ago(now, c.ageMs),
      })),
    }).state;

  it("none, or only disconnected, reads notConnected", () => {
    expect(chain([])).toBe("notConnected");
    expect(chain([{ status: "disconnected", ageMs: HOUR }])).toBe(
      "notConnected",
    );
  });

  it("boundary at 24 h", () => {
    expect(
      chain([{ status: "active", ageMs: DATENSTAND_CHAIN_MAX_AGE_MS }]),
    ).toBe("live");
    expect(
      chain([{ status: "active", ageMs: DATENSTAND_CHAIN_MAX_AGE_MS + 1000 }]),
    ).toBe("delayed");
  });

  it("error without a recent success is error; with one it is live", () => {
    expect(chain([{ status: "error", ageMs: null }])).toBe("error");
    expect(chain([{ status: "error", ageMs: 3 * DAY }])).toBe("error");
    expect(
      chain([
        { status: "error", ageMs: null },
        { status: "active", ageMs: HOUR },
      ]),
    ).toBe("live");
  });

  it("an active connection that never synced is delayed", () => {
    expect(chain([{ status: "active", ageMs: null }])).toBe("delayed");
  });
});

describe("classifyBank", () => {
  const bank = (
    connections: { status: string; ageMs: number | null }[],
    now = OPEN,
  ) =>
    classifyBank({
      now,
      connections: connections.map((c) => ({
        status: c.status,
        lastSyncedAt: c.ageMs == null ? null : ago(now, c.ageMs),
      })),
    }).state;

  it("none, or only revoked, reads notConnected", () => {
    expect(bank([])).toBe("notConnected");
    expect(bank([{ status: "revoked", ageMs: HOUR }])).toBe("notConnected");
  });

  it("boundary at 48 h", () => {
    expect(
      bank([{ status: "linked", ageMs: DATENSTAND_BANK_MAX_AGE_MS }]),
    ).toBe("live");
    expect(
      bank([{ status: "linked", ageMs: DATENSTAND_BANK_MAX_AGE_MS + 1000 }]),
    ).toBe("delayed");
  });

  it("error without a recent linked sync is error", () => {
    expect(bank([{ status: "error", ageMs: null }])).toBe("error");
    expect(
      bank([
        { status: "error", ageMs: HOUR },
        { status: "linked", ageMs: 5 * DAY },
      ]),
    ).toBe("error");
  });

  it("a recent linked sync wins over another connection's error", () => {
    expect(
      bank([
        { status: "error", ageMs: null },
        { status: "linked", ageMs: HOUR },
      ]),
    ).toBe("live");
  });

  it("ignores revoked rows", () => {
    expect(
      bank([
        { status: "revoked", ageMs: HOUR },
        { status: "linked", ageMs: 5 * DAY },
      ]),
    ).toBe("delayed");
  });
});

describe("buildDataStatusRows", () => {
  const healthy: DataStatusSnapshot = {
    equitiesFetchedAt: ago(OPEN, 5 * MIN),
    bitcoinFetchedAt: ago(OPEN, 5 * MIN),
    fx: { fetchedAt: ago(OPEN, HOUR), asOfDate: "2026-12-09" },
    chain: [{ status: "active", lastSuccessSyncedAt: ago(OPEN, HOUR) }],
    bank: [{ status: "linked", lastSyncedAt: ago(OPEN, HOUR) }],
  };

  it("returns the five rows in fixed order", () => {
    expect(buildDataStatusRows(healthy, OPEN).map((r) => r.id)).toEqual([
      "equities",
      "fx",
      "btcPrice",
      "btcChain",
      "bank",
    ]);
  });

  it("empty household loads: price rows noPrice, chain and bank notConnected", () => {
    const rows = buildDataStatusRows(EMPTY_DATA_STATUS_SNAPSHOT, OPEN);
    expect(rows.map((r) => r.state)).toEqual([
      "noPrice",
      "noPrice",
      "noPrice",
      "notConnected",
      "notConnected",
    ]);
  });

  it("a down equities feed changes only the equities row", () => {
    const base = buildDataStatusRows(healthy, OPEN);
    const down = buildDataStatusRows(
      { ...healthy, equitiesFetchedAt: ago(OPEN, 3 * HOUR) },
      OPEN,
    );
    expect(down[0]?.state).toBe("down");
    expect(down.slice(1)).toEqual(base.slice(1));
  });
});

describe("toBankStatusInputs", () => {
  it("keeps status and last sync only", () => {
    const out = toBankStatusInputs([
      {
        status: "linked",
        lastSyncedAt: null,
        ...({ institutionName: "Testbank", ibanMasked: "DE00" } as object),
      },
    ]);
    expect(out).toEqual([{ status: "linked", lastSyncedAt: null }]);
  });
});

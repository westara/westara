import { describe, expect, it } from "vitest";

import {
  isEuEquitySessionOpen,
  isUsEquitySessionOpen,
  resolveMarketSessionKind,
  resolveMarketSessionStatus,
} from "@/lib/captain/pricing/market-session-shared";

describe("isEuEquitySessionOpen", () => {
  it("returns true during weekday Frankfurt extended hours", () => {
    // Wednesday 10:00 Europe/Berlin (CEST in July)
    const open = new Date("2026-07-01T08:00:00.000Z");
    expect(isEuEquitySessionOpen(open)).toBe(true);
  });

  it("returns false on weekends", () => {
    const saturday = new Date("2026-07-04T10:00:00.000Z");
    expect(isEuEquitySessionOpen(saturday)).toBe(false);
  });

  it("returns false before 08:00 Berlin time on weekdays", () => {
    const early = new Date("2026-07-01T04:00:00.000Z");
    expect(isEuEquitySessionOpen(early)).toBe(false);
  });
});

describe("isUsEquitySessionOpen", () => {
  it("returns true during weekday NY regular hours", () => {
    // Wednesday 10:00 America/New_York (EDT in July = 14:00 UTC)
    const open = new Date("2026-07-01T14:00:00.000Z");
    expect(isUsEquitySessionOpen(open)).toBe(true);
  });

  it("returns false before 09:30 New York", () => {
    // 09:00 EDT = 13:00 UTC
    const early = new Date("2026-07-01T13:00:00.000Z");
    expect(isUsEquitySessionOpen(early)).toBe(false);
  });

  it("returns false on weekends", () => {
    const saturday = new Date("2026-07-04T15:00:00.000Z");
    expect(isUsEquitySessionOpen(saturday)).toBe(false);
  });
});

describe("resolveMarketSessionKind / status", () => {
  it("maps venues by asset class and ticker", () => {
    expect(resolveMarketSessionKind("us_equity", "AAPL")).toBe("us_equity");
    expect(resolveMarketSessionKind("eu_equity", "SAP.DE")).toBe("eu_equity");
    expect(resolveMarketSessionKind("etf", "VWCE.DE")).toBe("eu_equity");
    expect(resolveMarketSessionKind("etf", "SPY")).toBe("us_equity");
    expect(resolveMarketSessionKind("bitcoin", "BTC")).toBe("crypto");
    expect(resolveMarketSessionKind("cash", "EUR")).toBe("none");
  });

  it("reports open/closed/always_open/none", () => {
    const usOpen = new Date("2026-07-01T14:00:00.000Z");
    const usClosed = new Date("2026-07-01T22:00:00.000Z");
    expect(resolveMarketSessionStatus("us_equity", "AAPL", usOpen)).toBe(
      "open",
    );
    expect(resolveMarketSessionStatus("us_equity", "AAPL", usClosed)).toBe(
      "closed",
    );
    expect(resolveMarketSessionStatus("bitcoin", "BTC", usClosed)).toBe(
      "always_open",
    );
    expect(resolveMarketSessionStatus("cash", "EUR", usOpen)).toBe("none");
  });
});

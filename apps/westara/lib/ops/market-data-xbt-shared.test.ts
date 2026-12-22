import { describe, expect, it } from "vitest";

import { parseOpsPriceCronRun } from "@/lib/ops/market-data-integration-shared";
import {
  describeOpsXbtProbe,
  EMPTY_OPS_XBT_REFERENCE,
  type OpsXbtReferenceStatus,
  opsPriceCronXbtNote,
  opsXbtReferenceNote,
} from "@/lib/ops/market-data-xbt-shared";

const ready: OpsXbtReferenceStatus = {
  ...EMPTY_OPS_XBT_REFERENCE,
  readOk: true,
  cachePresent: true,
  source: "xbt.live",
  currency: "EUR",
  priceEur: 280,
  referenceDate: "2026-10-28",
  bookCount: 2,
};

describe("opsXbtReferenceNote", () => {
  it("keeps a present EUR reference separate from the live print", () => {
    expect(opsXbtReferenceNote(ready)).toMatch(/daily reference in EUR/);
    expect(opsXbtReferenceNote(ready)).toMatch(/live print is not/);
  });

  it("says the cron skipped the write when a book has no row", () => {
    expect(
      opsXbtReferenceNote({
        ...ready,
        cachePresent: false,
        source: null,
        currency: null,
        priceEur: null,
      }),
    ).toMatch(/USD→EUR is missing/);
  });

  it("does not ask xbt.live when no book holds BTCB2", () => {
    expect(
      opsXbtReferenceNote({
        ...ready,
        cachePresent: false,
        source: null,
        priceEur: null,
        bookCount: 0,
      }),
    ).toMatch(/does not ask xbt.live/);
  });

  it("rejects a CoinGecko source on the fork row", () => {
    expect(
      opsXbtReferenceNote({
        ...ready,
        cachePresent: false,
        source: "coingecko:bitcoin",
        priceEur: null,
      }),
    ).toMatch(/must come from xbt.live/);
  });

  it("does not show a non-EUR cache row as the mark", () => {
    expect(
      opsXbtReferenceNote({
        ...ready,
        cachePresent: false,
        currency: "USD",
        priceEur: null,
      }),
    ).toMatch(/not in EUR/);
  });
});

describe("describeOpsXbtProbe", () => {
  it("refuses to treat the USD rate as the mark when FX is missing", () => {
    expect(
      describeOpsXbtProbe({
        referenceDate: "2026-10-28",
        priceUsd: 301.75,
        fxOk: false,
      }),
    ).toMatch(/USD rate is not the mark/);
  });

  it("names the reference day when FX is present", () => {
    expect(
      describeOpsXbtProbe({
        referenceDate: "2026-10-28",
        priceUsd: 301.75,
        fxOk: true,
      }),
    ).toBe("Daily reference 2026-10-28. The live print is not the mark.");
  });
});

describe("opsPriceCronXbtNote", () => {
  it("names xbt.live only when the fork key failed", () => {
    expect(opsPriceCronXbtNote(["AAPL:us_equity"])).toBeNull();
    expect(opsPriceCronXbtNote(["BTC:bitcoin"])).toBeNull();
    expect(opsPriceCronXbtNote(["BTCB2:bitcoin"])).toBe("xbt.live");
    expect(opsPriceCronXbtNote(["BIP110:bitcoin"])).toBe("xbt.live");
  });

  it("appends the name on the price-cron detail", () => {
    const run = parseOpsPriceCronRun({
      createdAt: "2026-10-29T12:00:00.000Z",
      metadata: {
        ok: true,
        failedSymbols: ["BTCB2:bitcoin"],
        cacheMs: 40,
      },
    });
    expect(run.detail).toMatch(/xbt\.live/);
    expect(run.skipped).toBe(false);
  });
});

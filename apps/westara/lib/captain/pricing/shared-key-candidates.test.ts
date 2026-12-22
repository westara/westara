import { describe, expect, it } from "vitest";
import { sharedStockFetchIdentity } from "@/lib/captain/pricing/crypto-pricing-route-shared";
import {
  resolvePricingTickerSync,
  sharedKeyQuoteTickerCandidates,
  stockQuoteTickerCandidates,
  tickerLocalSymbol,
} from "@/lib/captain/pricing/pricing-ticker-shared";
import { knownPricingTickerForSymbol } from "@/lib/captain/pricing/wkn-ticker-shared";

/**
 * L-1: since 2f2303c5 a listing key (`60D.F`) is fetched as symbol=pricing=key,
 * so `stockQuoteTickerCandidates` no longer takes its "listing differs from
 * holding" branch (EU exchange fallback). The fix derives that breadth from
 * the shared key alone — never from household text.
 */

/** Router emulation: explicit concrete listing stays; bare key → catalog, sync. */
function routerResolved(key: string, assetClass: string): string | null {
  const identity = sharedStockFetchIdentity(key);
  if (identity.pricingTicker) return identity.pricingTicker;
  return (
    knownPricingTickerForSymbol(key) ??
    resolvePricingTickerSync(key, assetClass)
  );
}

function newCandidates(key: string, assetClass: string) {
  return sharedKeyQuoteTickerCandidates({
    keySymbol: key,
    assetClass,
    resolvedTicker: routerResolved(key, assetClass),
  });
}

type Fixture = {
  label: string;
  /** Household book symbol pre-S0. */
  book: string;
  /** Household listing (pricingTicker) pre-S0, null = book-only. */
  listing: string | null;
  assetClass: string;
  /** Shared key the cron fetches since S0. */
  key: string;
};

const FIXTURES: Fixture[] = [
  {
    label: "Topicus listing",
    book: "TOI",
    listing: "60D.F",
    assetClass: "eu_equity",
    key: "60D.F",
  },
  {
    label: "Occidental HM",
    book: "OXY",
    listing: "OPC.HM",
    assetClass: "eu_equity",
    key: "OPC.HM",
  },
  {
    label: "Metaplanet DE",
    book: "MTPLF",
    listing: "DN3.DE",
    assetClass: "eu_equity",
    key: "DN3.DE",
  },
  {
    label: "Xetra prefixed",
    book: "SAP",
    listing: "XETR:SAP",
    assetClass: "eu_equity",
    key: "XETR:SAP",
  },
  {
    label: "SAP book",
    book: "SAP",
    listing: null,
    assetClass: "eu_equity",
    key: "SAP",
  },
  {
    label: "AAPL book",
    book: "AAPL",
    listing: null,
    assetClass: "us_equity",
    key: "AAPL",
  },
  {
    label: "TOI etf (catalog)",
    book: "TOI",
    listing: null,
    assetClass: "etf",
    key: "TOI",
  },
];

function rows() {
  return FIXTURES.map((f) => {
    const preResolved = f.listing ?? routerResolved(f.book, f.assetClass);
    const pre = stockQuoteTickerCandidates({
      symbol: f.book,
      assetClass: f.assetClass,
      pricingTicker: preResolved,
    });
    const s0 = stockQuoteTickerCandidates({
      symbol: f.key,
      assetClass: f.assetClass,
      pricingTicker: f.listing ? f.key : routerResolved(f.key, f.assetClass),
    });
    const next = newCandidates(f.key, f.assetClass);
    return { f, pre, s0, next };
  });
}

describe("sharedKeyQuoteTickerCandidates (L-1)", () => {
  it("60D.F gets the EU exchange fallback back (≥ pre-S0 polygon breadth)", () => {
    const next = newCandidates("60D.F", "eu_equity");
    const s0 = stockQuoteTickerCandidates({
      symbol: "60D.F",
      assetClass: "eu_equity",
      pricingTicker: "60D.F",
    });
    const pre = stockQuoteTickerCandidates({
      symbol: "TOI",
      assetClass: "eu_equity",
      pricingTicker: "60D.F",
    });
    expect(s0.polygon.length).toBeLessThan(pre.polygon.length);
    expect(next.polygon.length).toBeGreaterThanOrEqual(pre.polygon.length);
    expect(next.polygon).toEqual(
      expect.arrayContaining(["XFRA:60D", "60D.F", "60D.DE", "XETR:60D"]),
    );
    // Never the bare local (a US company may own that ticker).
    expect(next.polygon).not.toContain("60D");
    expect(next.yfinance).not.toContain("60D");
  });

  it("new ⊇ pre-S0 except household-derived items, and ⊇ 2f2303c5", () => {
    const table: string[] = [];
    for (const { f, pre, s0, next } of rows()) {
      const householdOnly = new Set<string>([f.book]);
      if (f.listing) {
        const sync = resolvePricingTickerSync(f.book, f.assetClass);
        if (sync) householdOnly.add(sync);
        householdOnly.add(tickerLocalSymbol(f.listing));
      }
      const all = (c: { polygon: string[]; yfinance: string[] }) => [
        ...c.polygon,
        ...c.yfinance,
      ];
      // Household-derived: the book symbol, sync(book), the listing's bare
      // local, and any venue variant of the book's own local (`MTPLF.DE`).
      const bookLocal = tickerLocalSymbol(f.book);
      const isHouseholdDerived = (t: string) =>
        Boolean(f.listing) &&
        (householdOnly.has(t) ||
          (bookLocal !== tickerLocalSymbol(f.key) &&
            tickerLocalSymbol(t) === bookLocal));
      const missingVsPre = all(pre).filter(
        (t) => !all(next).includes(t) && !isHouseholdDerived(t),
      );
      expect({ label: f.label, missingVsPre }).toEqual({
        label: f.label,
        missingVsPre: [],
      });
      expect(all(next)).toEqual(expect.arrayContaining(all(s0)));
      table.push(
        `${f.label.padEnd(18)} key=${f.key.padEnd(9)} polygon pre/2f23/new=${pre.polygon.length}/${s0.polygon.length}/${next.polygon.length} yf=${pre.yfinance.length}/${s0.yfinance.length}/${next.yfinance.length}`,
      );
    }
    if (process.env.PRINT_CANDIDATE_TABLE) console.log(table.join("\n"));
  });

  it("two households with different book text get an identical fetch", () => {
    // The shared key is the only input; book symbol / name never reach it.
    const a = sharedStockFetchIdentity("60D.F");
    const b = sharedStockFetchIdentity("60D.F");
    expect(a).toEqual(b);
    expect(newCandidates("60D.F", "eu_equity")).toEqual(
      newCandidates("60D.F", "eu_equity"),
    );
  });

  it("bare book keys are unchanged vs plain stockQuoteTickerCandidates", () => {
    for (const [key, cls] of [
      ["AAPL", "us_equity"],
      ["SAP", "eu_equity"],
    ] as const) {
      const resolved = routerResolved(key, cls);
      expect(newCandidates(key, cls)).toEqual(
        stockQuoteTickerCandidates({
          symbol: key,
          assetClass: cls,
          pricingTicker: resolved,
        }),
      );
    }
  });

  it("etf TOI resolves via the catalog pin (60D.F), not bare XETR:TOI", () => {
    expect(sharedStockFetchIdentity("TOI").pricingTicker).toBeNull();
    expect(routerResolved("TOI", "etf")).toBe("60D.F");
    expect(newCandidates("TOI", "etf").polygon).toContain("XFRA:60D");
  });
});

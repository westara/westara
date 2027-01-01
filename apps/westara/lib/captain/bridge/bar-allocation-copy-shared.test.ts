import { describe, expect, it } from "vitest";

import {
  barTreasuryWithOneBitcoin,
  formatBarAllocationLine,
  formatBarBitcoinSplit,
} from "@/lib/captain/bridge/bar-allocation-copy-shared";
import { formatLocaleForUiLocale } from "@/lib/i18n/config";

describe("formatBarAllocationLine", () => {
  const en = formatLocaleForUiLocale("en");
  const de = formatLocaleForUiLocale("de");

  it("formats equities, cash, and BTC slices (English UI, English numbers)", () => {
    expect(
      formatBarAllocationLine(
        { equitiesPct: 50, cashPct: 10, btcPct: 40 },
        "{equities} eq · {cash} {cashLabel} · {btc} BTC",
        "cash",
        en,
      ),
    ).toBe("50.0% eq · 10.0% cash · 40.0% BTC");
  });

  it("uses smart cash label (currency code)", () => {
    expect(
      formatBarAllocationLine(
        { equitiesPct: 50, cashPct: 10, btcPct: 40, cashCurrencies: ["EUR"] },
        "{equities} eq · {cash} {cashLabel} · {btc} BTC",
        "EUR",
        en,
      ),
    ).toBe("50.0% eq · 10.0% EUR · 40.0% BTC");
  });

  it("localizes segment words and DE decimal separators", () => {
    expect(
      formatBarAllocationLine(
        { equitiesPct: 50.5, cashPct: 10.2, btcPct: 39.3 },
        "{equities} Aktien · {cash} {cashLabel} · {btc} BTC",
        "Bargeld",
        de,
      ),
    ).toBe("50,5\u00a0% Aktien · 10,2\u00a0% Bargeld · 39,3\u00a0% BTC");
  });

  it("adds both coins into one Bitcoin share and names them in the detail", () => {
    const template = "{equities} eq · {cash} {cashLabel} · {btc} Bitcoin";
    const both = {
      equitiesPct: 60.6,
      cashPct: 10.5,
      btcPct: 27.8,
      xbtPct: 1.1,
    };
    expect(formatBarAllocationLine(both, template, "cash", en)).toBe(
      "60.6% eq · 10.5% cash · 28.9% Bitcoin",
    );
    expect(formatBarBitcoinSplit(both, en)).toBe(
      "Bitcoin BTC 27.8%, Bitcoin XBT 1.1%",
    );
    expect(barTreasuryWithOneBitcoin(both)).toMatchObject({ xbtPct: 0 });
    expect(barTreasuryWithOneBitcoin(both).btcPct).toBeCloseTo(28.9, 10);
  });

  it("needs no detail while the book holds one coin", () => {
    const btcOnly = { equitiesPct: 50, cashPct: 10, btcPct: 40 };
    const xbtOnly = { equitiesPct: 50, cashPct: 10, btcPct: 0, xbtPct: 40 };
    const template = "{btc} Bitcoin";
    expect(formatBarBitcoinSplit(btcOnly, en)).toBeNull();
    expect(formatBarBitcoinSplit(xbtOnly, en)).toBeNull();
    expect(formatBarAllocationLine(xbtOnly, template, "cash", en)).toBe(
      "40.0% Bitcoin XBT",
    );
    expect(formatBarAllocationLine(btcOnly, template, "cash", en)).toBe(
      "40.0% Bitcoin",
    );
  });

  it("names Bitcoin XBT in every locale when the book holds only that coin", () => {
    const de = "{equities} Anlagen · {cash} {cashLabel} · {btc} Bitcoin";
    const xbtOnly = { equitiesPct: 50, cashPct: 10, btcPct: 0, xbtPct: 40 };
    const btcOnly = { equitiesPct: 50, cashPct: 10, btcPct: 40 };
    const both = { equitiesPct: 50, cashPct: 10, btcPct: 30, xbtPct: 10 };
    const line = (treasury: typeof xbtOnly | typeof btcOnly) =>
      formatBarAllocationLine(treasury, de, "EUR", "de-DE");
    expect(line(xbtOnly)).toMatch(/ · 40,0\s%\sBitcoin XBT$/);
    expect(line(btcOnly)).toMatch(/ · 40,0\s%\sBitcoin$/);
    expect(line(both)).toMatch(/ · 40,0\s%\sBitcoin$/);
    expect(
      formatBarAllocationLine(xbtOnly, "{btc} Bitcoin XBT", "cash", en),
    ).toBe("40.0% Bitcoin XBT");
  });

  it("omits categories that are 0% (or round to 0.0%)", () => {
    const template =
      "{equities} Investments · {cash} {cashLabel} · {btc} Bitcoin";
    expect(
      formatBarAllocationLine(
        { equitiesPct: 70, cashPct: 30, btcPct: 0 },
        template,
        "EUR",
        en,
      ),
    ).toBe("70.0% Investments · 30.0% EUR");
    expect(
      formatBarAllocationLine(
        { equitiesPct: 0, cashPct: 100, btcPct: 0.04 },
        template,
        "EUR",
        en,
      ),
    ).toBe("100.0% EUR");
    expect(
      formatBarAllocationLine(
        { equitiesPct: 0, cashPct: 0, btcPct: 0 },
        template,
        "EUR",
        en,
      ),
    ).toBe("0.0% Investments · 0.0% EUR · 0.0% Bitcoin");
  });
});

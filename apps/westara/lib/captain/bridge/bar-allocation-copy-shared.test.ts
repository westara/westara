import { describe, expect, it } from "vitest";

import { formatBarAllocationLine } from "@/lib/captain/bridge/bar-allocation-copy-shared";
import { formatLocaleForUiLocale } from "@/lib/i18n/config";

describe("formatBarAllocationLine", () => {
  const en = formatLocaleForUiLocale("en");
  const de = formatLocaleForUiLocale("de");

  it("formats equities, cash, and BTC slices (English UI, European numbers)", () => {
    expect(
      formatBarAllocationLine(
        { equitiesPct: 50, cashPct: 10, btcPct: 40 },
        "{equities} eq · {cash} {cashLabel} · {btc} BTC",
        "cash",
        en,
      ),
    ).toBe("50,0\u00a0% eq · 10,0\u00a0% cash · 40,0\u00a0% BTC");
  });

  it("uses smart cash label (currency code)", () => {
    expect(
      formatBarAllocationLine(
        { equitiesPct: 50, cashPct: 10, btcPct: 40, cashCurrencies: ["EUR"] },
        "{equities} eq · {cash} {cashLabel} · {btc} BTC",
        "EUR",
        en,
      ),
    ).toBe("50,0\u00a0% eq · 10,0\u00a0% EUR · 40,0\u00a0% BTC");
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

  it("appends XBT only when its weight is positive", () => {
    const template = "{equities} eq · {cash} {cashLabel} · {btc} BTC";
    expect(
      formatBarAllocationLine(
        { equitiesPct: 50, cashPct: 10, btcPct: 40, xbtPct: 0 },
        template,
        "cash",
        en,
      ),
    ).toBe("50,0\u00a0% eq · 10,0\u00a0% cash · 40,0\u00a0% BTC");
    expect(
      formatBarAllocationLine(
        { equitiesPct: 40, cashPct: 10, btcPct: 30, xbtPct: 20 },
        template,
        "cash",
        en,
      ),
    ).toBe(
      "40,0\u00a0% eq · 10,0\u00a0% cash · 30,0\u00a0% BTC · 20,0\u00a0% Bitcoin XBT",
    );
  });
});

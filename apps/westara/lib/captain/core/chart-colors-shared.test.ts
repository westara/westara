import { describe, expect, it } from "vitest";

import {
  cashCurrencyChartTheme,
  chartColorCssKey,
} from "@/lib/captain/core/chart-colors-shared";

describe("chartColorCssKey", () => {
  it("sanitizes cash:EUR for CSS custom properties", () => {
    expect(chartColorCssKey("cash:EUR")).toBe("cash-EUR");
    expect(chartColorCssKey("us_equity")).toBe("us_equity");
    expect(chartColorCssKey("eq:AAPL")).toBe("eq-AAPL");
  });
});

describe("cashCurrencyChartTheme", () => {
  it("returns light and dark pairs for known fiats", () => {
    const eur = cashCurrencyChartTheme("EUR");
    expect(eur.theme.light).toMatch(/^hsl\(/);
    expect(eur.theme.dark).toMatch(/^hsl\(/);
    expect(eur.theme.light).not.toBe(eur.theme.dark);
  });

  it("is stable for unknown codes", () => {
    expect(cashCurrencyChartTheme("NOK").theme.light).toBe(
      cashCurrencyChartTheme("NOK").theme.light,
    );
  });
});

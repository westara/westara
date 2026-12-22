import { describe, expect, it } from "vitest";

import { explainKpiReportingCurrency } from "@/lib/captain/ai/explain-kpi-reporting-currency-shared";

describe("explainKpiReportingCurrency", () => {
  it("reads baseCurrency from explain tool input", () => {
    expect(
      explainKpiReportingCurrency({
        topic: "savings-rate",
        rate: 10,
        income: 100,
        consumption: 90,
        windowDays: 90,
        baseCurrency: "chf",
      }),
    ).toBe("CHF");
  });

  it("falls back to household default when missing", () => {
    expect(
      explainKpiReportingCurrency({
        topic: "cash-runway",
        runwayMonths: 3,
        cashOnHand: 1000,
        burn: 300,
      }),
    ).toBe("EUR");
  });
});

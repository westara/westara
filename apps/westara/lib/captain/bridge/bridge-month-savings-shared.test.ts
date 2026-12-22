import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { bridgeMonthSavingsRate } from "./bridge-month-savings-shared";

describe("bridgeMonthSavingsRate", () => {
  it("(income − spending) / income, green while positive", () => {
    const rate = bridgeMonthSavingsRate({
      incomeActual: 5200,
      expenseActual: 2914.6,
    });
    expect(rate?.ratePct).toBeCloseTo(43.95, 2);
    expect(rate?.tone).toBe("growth");
    expect(rate?.income).toBe(5200);
    expect(rate?.expense).toBe(2914.6);
  });

  it("spending above income: negative rate in neutral ink, never red", () => {
    const rate = bridgeMonthSavingsRate({
      incomeActual: 2000,
      expenseActual: 2500,
    });
    expect(rate?.ratePct).toBeCloseTo(-25, 6);
    expect(rate?.tone).toBe("neutral");
  });

  it("break-even is neutral", () => {
    expect(
      bridgeMonthSavingsRate({ incomeActual: 1000, expenseActual: 1000 })?.tone,
    ).toBe("neutral");
  });

  it("no spending: the whole income is saved", () => {
    expect(
      bridgeMonthSavingsRate({ incomeActual: 1000, expenseActual: 0 })?.ratePct,
    ).toBe(100);
  });

  it("no income: no rate, the card hides", () => {
    expect(
      bridgeMonthSavingsRate({ incomeActual: 0, expenseActual: 800 }),
    ).toBeNull();
    expect(
      bridgeMonthSavingsRate({ incomeActual: Number.NaN, expenseActual: 800 }),
    ).toBeNull();
  });

  it("reads signed amounts as magnitudes", () => {
    expect(
      bridgeMonthSavingsRate({ incomeActual: 4000, expenseActual: -1000 })
        ?.ratePct,
    ).toBe(75);
  });
});

describe("Sparquote in „Monat im Blick“ (Haushalt, mockup E)", () => {
  const overview = readFileSync(
    path.join(
      process.cwd(),
      "components/captain/bridge/bridge-cashflow-overview.tsx",
    ),
    "utf8",
  );
  const facts = overview.slice(
    overview.indexOf("const glanceFacts:"),
    overview.indexOf("const glanceCard ="),
  );
  const savings = facts.slice(
    facts.indexOf('key: "savings"'),
    facts.indexOf('key: "runway"'),
  );

  it("reads the month's rate in ink: green stays for „Luft im Plan“", () => {
    expect(savings).toContain("charts.cashflowSavingsMonth");
    expect(savings).toContain("monthSavingsFigure");
    expect(facts).not.toContain("CAPTAIN_STATUS_POSITIVE_TEXT");
    expect(facts).not.toContain("crimson");
  });

  it("puts 90 days under the rate and runway on its own line, masked in privacy mode", () => {
    expect(savings).toContain("cfoGlance?.savingsText");
    expect(savings).toContain("<BridgePrivacyDots");
    expect(savings).toContain("masked(");
    expect(facts).toContain("masked(cfoGlance.runwayText)");
    expect(overview).toContain("cfoPackGlanceTexts(");
  });
});

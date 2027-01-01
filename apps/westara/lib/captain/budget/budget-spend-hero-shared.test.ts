import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  categoryRowBar,
  spendHeroBookingCounts,
  spendHeroLegendPlan,
  spendHeroPeriodProgress,
  spendHeroPlanMeter,
  spendHeroPlanOver,
  spendHeroPlanReadout,
  spendHeroPlanRemaining,
  spendHeroTodayMarkPct,
  spendMonthStripBars,
} from "@/lib/captain/budget/budget-spend-hero-shared";

describe("spendHeroLegendPlan", () => {
  it("keeps the bar at the share and hatches only the cap past the plan", () => {
    const projects = spendHeroLegendPlan(866.33, 2109.66, 24.6);
    expect(projects.overPct).toBeGreaterThan(0);
    expect(projects.planPct + projects.overPct).toBeCloseTo(100);
    expect(projects.planMarkPct).toBeLessThan(24.6);

    const rent = spendHeroLegendPlan(2019, 1234.5, 23.3);
    expect(rent.overPct).toBe(0);
    expect(rent.planMarkPct).toBeGreaterThan(23.3);

    const transport = spendHeroLegendPlan(793.4, 814.03, 9.5);
    expect(transport.overPct).toBeGreaterThan(0);
    expect(transport.planMarkPct).toBeLessThan(9.5);

    expect(spendHeroLegendPlan(0, 36, 8).planMarkPct).toBeNull();
    expect(spendHeroLegendPlan(null, 100, 8).planMarkPct).toBeNull();
  });
});

describe("spendHeroBookingCounts", () => {
  it("counts expense bookings and skips the split parent", () => {
    const counts = spendHeroBookingCounts([
      { flow: "expense", category: "Rent", splitRole: null },
      { flow: "expense", category: "Groceries", splitRole: null },
      { flow: "expense", category: "Groceries", splitRole: null },
      { flow: "expense", category: "Split", splitRole: "identity" },
      { flow: "expense", category: "Groceries", splitRole: "leg" },
      { flow: "income", category: "Salary", splitRole: null },
    ]);
    expect(counts.get("Rent")).toBe(1);
    expect(counts.get("Groceries")).toBe(3);
    expect(counts.has("Split")).toBe(false);
    expect(counts.has("Salary")).toBe(false);
  });

  it("counts income bookings when asked", () => {
    const counts = spendHeroBookingCounts(
      [
        { flow: "income", category: "Salary", splitRole: null },
        { flow: "income", category: "Salary", splitRole: null },
        { flow: "expense", category: "Rent", splitRole: null },
      ],
      "income",
    );
    expect(counts.get("Salary")).toBe(2);
    expect(counts.has("Rent")).toBe(false);
  });
});

describe("categoryRowBar", () => {
  it("fills the plan track under plan, with no plan line", () => {
    expect(categoryRowBar("plan", 40, 100, 20)).toEqual({
      fillPct: 40,
      planPct: 100,
      overPct: 0,
      planMarkPct: null,
    });
  });

  it("hatches the part past the plan on a full track", () => {
    const bar = categoryRowBar("plan", 125, 100, 50);
    expect(bar?.fillPct).toBe(100);
    expect(bar?.planPct).toBeCloseTo(80);
    expect(bar?.overPct).toBeCloseTo(20);
    expect(bar?.planMarkPct).toBeCloseTo(80);
  });

  it("shows an empty track for a planned row with nothing booked", () => {
    expect(categoryRowBar("plan", 0, 100, 0)?.fillPct).toBe(0);
  });

  it("hides the plan bar without a plan", () => {
    expect(categoryRowBar("plan", 40, 0, 20)).toBeNull();
  });

  it("draws the share with the plan line in the share lens", () => {
    expect(categoryRowBar("share", 40, 80, 20)).toEqual({
      fillPct: 20,
      planPct: 100,
      overPct: 0,
      planMarkPct: 40,
    });
    expect(categoryRowBar("share", 40, 0, 20)?.planMarkPct).toBeNull();
    expect(categoryRowBar("share", 0, 80, 0)).toBeNull();
  });
});

describe("spend hero plan meter", () => {
  it("hides the meter when the plan percent is unknown", () => {
    expect(spendHeroPlanMeter(null)).toBeNull();
    expect(spendHeroPlanMeter(Number.NaN)).toBeNull();
    expect(spendHeroPlanMeter(Number.POSITIVE_INFINITY)).toBeNull();
  });

  it("keeps the under-plan bar as one fill, including a rounded 100%", () => {
    expect(spendHeroPlanMeter(15.1)).toEqual({ planPct: 15.1, overPct: 0 });
    expect(spendHeroPlanMeter(96.1)).toEqual({ planPct: 96.1, overPct: 0 });
    expect(spendHeroPlanMeter(100)).toEqual({ planPct: 100, overPct: 0 });
    expect(spendHeroPlanMeter(100.04)).toEqual({ planPct: 100, overPct: 0 });
    expect(spendHeroPlanMeter(0)).toEqual({ planPct: 0, overPct: 0 });
  });

  it("splits 120,8% into the plan's share and the overage", () => {
    const meter = spendHeroPlanMeter(120.8);
    expect(meter?.planPct).toBeCloseTo((100 / 120.8) * 100, 5);
    expect(meter?.overPct).toBeCloseTo(100 - (100 / 120.8) * 100, 5);
    expect((meter?.planPct ?? 0) + (meter?.overPct ?? 0)).toBeCloseTo(100);
  });

  it("keeps a just-over tail and a far-over plan mark readable", () => {
    const just = spendHeroPlanMeter(100.2);
    expect(just).toEqual({ planPct: 96, overPct: 4 });
    const far = spendHeroPlanMeter(1000);
    expect(far).toEqual({ planPct: 12, overPct: 88 });
  });

  it("reports leftover only under plan and the overage only past it", () => {
    expect(spendHeroPlanRemaining(3200, 3074.35)).toBeCloseTo(125.65);
    expect(spendHeroPlanRemaining(4890, 5011.36)).toBeNull();
    expect(spendHeroPlanRemaining(0, 10)).toBeNull();
    expect(spendHeroPlanOver(4890, 5011.36)).toBeCloseTo(121.36);
    expect(spendHeroPlanOver(3200, 3074.35)).toBeNull();
    expect(spendHeroPlanOver(0, 10)).toBeNull();
    expect(spendHeroPlanOver(100, 100)).toBeNull();
    expect(spendHeroPlanOver(100, 100.005)).toBeNull();
    expect(spendHeroPlanOver(100, 100.006)).toBeCloseTo(0.006);
  });
});

describe("spend hero plan readout", () => {
  it("hides the meter when the shared percent is null", () => {
    expect(spendHeroPlanReadout(1000, 2500, null)).toBeNull();
    expect(spendHeroPlanReadout(0, 10, null)).toBeNull();
  });

  it("uses the real ratio past twice the plan", () => {
    const readout = spendHeroPlanReadout(1000, 2500, 200);
    expect(readout?.spentPct).toBe(250);
    expect(readout?.meter.planPct).toBeCloseTo(40, 5);
    expect(readout?.meter.overPct).toBeCloseTo(60, 5);
    expect(readout?.overAmount).toBeCloseTo(1500);
    expect(readout?.remaining).toBeNull();
  });

  it("keeps the plan mark readable when the ratio is far past 200", () => {
    const readout = spendHeroPlanReadout(100, 1000, 200);
    expect(readout?.spentPct).toBe(1000);
    expect(readout?.meter).toEqual({ planPct: 12, overPct: 88 });
    expect(readout?.overAmount).toBeCloseTo(900);
  });

  it("whispers a real overage that still prints as 100,0%", () => {
    const planned = 4890;
    const actual = planned + planned * 0.0004;
    const readout = spendHeroPlanReadout(planned, actual, 100.04);
    expect(readout?.spentPct).toBeCloseTo(100.04, 5);
    expect(readout?.meter).toEqual({ planPct: 100, overPct: 0 });
    expect(readout?.overAmount).toBeCloseTo(planned * 0.0004, 2);
    expect(readout?.remaining).toBeNull();
  });

  it("hatches once the one-decimal label leaves 100,0%", () => {
    const under = spendHeroPlanReadout(1000, 1000 * 1.0004, 100.04);
    expect(under?.meter.overPct).toBe(0);
    const over = spendHeroPlanReadout(1000, 1000 * 1.0005, 100.05);
    expect(over?.spentPct).toBeCloseTo(100.05, 5);
    expect(over?.meter).toEqual({ planPct: 96, overPct: 4 });
    expect(over?.overAmount).toBeCloseTo(0.5, 5);
  });

  it("clamps a negative actual to an empty bar and does not hatch", () => {
    const readout = spendHeroPlanReadout(1000, -50, -5);
    expect(readout?.spentPct).toBe(-5);
    expect(readout?.meter).toEqual({ planPct: 0, overPct: 0 });
    expect(readout?.overAmount).toBeNull();
    expect(readout?.remaining).toBeCloseTo(1050);
  });
});

describe("spend hero clarity", () => {
  const hero = readFileSync(
    path.join(
      process.cwd(),
      "components/captain/budget/budget-spend-answer-hero.tsx",
    ),
    "utf8",
  );
  const page = readFileSync(
    path.join(process.cwd(), "components/captain/budget/budget-deep-dive.tsx"),
    "utf8",
  );
  const route = readFileSync(
    path.join(process.cwd(), "app/(captain)/budget/spend/page.tsx"),
    "utf8",
  );
  const css = readFileSync(path.join(process.cwd(), "app/globals.css"), "utf8");

  it("reads the formula with the figure and keeps the figure and meter", () => {
    expect(hero).toContain('metaTone="read"');
    expect(hero).toContain(
      '<FormattedNumericText text={meta} zero="figure" />',
    );
    expect(hero).toContain('surface="hero"');
    expect(css).toMatch(
      /\.captain-answer-hero__meta--read \{[^}]*font-size: 1rem;/,
    );
    expect(css).toMatch(
      /\.captain-answer-hero__meta--read \{\s*font-size: 0\.875rem;/,
    );
    expect(css).toContain(".captain-answer-hero__value--negative");
    expect(css).toContain(".captain-answer-hero__meter-fill");
  });

  it("drops the page whisper and leaves where-it-went to the category list", () => {
    expect(route).not.toContain('description: t("shellDescription")');
    expect(page).not.toContain("description={shell.description}");
    expect(page).not.toContain("showDescription");
    expect(hero).not.toContain("legendTitle=");
    expect(hero).not.toContain("BudgetCategoryIcon");
  });

  it("states the period in gold under the title and keeps the hero on the result", () => {
    // A running period with a plan leads with spending so far; a finished
    // one leads with the result.
    expect(hero).toContain(
      "const leadSpend = periodProgress != null && meter != null;",
    );
    expect(hero).toMatch(/leadSpend\s*\?\s*spend\.heroSpentSoFar/);
    expect(hero).toContain("spend.kpiNetLabelSoFar");
    expect(hero).toContain("spend.heroMetaResult(signed(net))");
    expect(hero).not.toContain("periodLabel");
    expect(page).toContain("<BudgetSpendPeriodStepper");
    expect(css).toMatch(/\.captain-page-header__scope \{[^}]*font-size: 1rem;/);
    expect(css).toMatch(
      /\.captain-page-header__scope \{[^}]*color: var\(--captain-gold\);/,
    );
    expect(css).toMatch(
      /\.captain-page-header__scope \{\s*font-size: 0\.9375rem;/,
    );
  });
});

describe("spendHeroPeriodProgress", () => {
  it("measures the running month, today included", () => {
    const progress = spendHeroPeriodProgress(2026, 12, "2026-12-07");
    expect(progress).toMatchObject({ day: 7, days: 31 });
    expect(progress?.elapsedPct).toBeCloseTo(22.58, 2);
  });

  it("handles February in a leap year", () => {
    expect(spendHeroPeriodProgress(2028, 2, "2028-02-29")).toMatchObject({
      day: 29,
      days: 29,
      elapsedPct: 100,
    });
  });

  it("measures the running year for all months", () => {
    expect(spendHeroPeriodProgress(2026, null, "2026-02-01")).toMatchObject({
      day: 32,
      days: 365,
    });
  });

  it("has no pace for past, future or other-year periods", () => {
    expect(spendHeroPeriodProgress(2026, 11, "2026-12-07")).toBeNull();
    expect(spendHeroPeriodProgress(2025, 12, "2026-12-07")).toBeNull();
    expect(spendHeroPeriodProgress(2025, null, "2026-12-07")).toBeNull();
    expect(spendHeroPeriodProgress(2026, 12, "not-a-date")).toBeNull();
  });
});

describe("spendHeroTodayMarkPct", () => {
  it("sits on the plan scale under plan", () => {
    expect(spendHeroTodayMarkPct(23, { planPct: 39, overPct: 0 })).toBe(23);
  });

  it("shrinks onto the plan share when over plan", () => {
    expect(spendHeroTodayMarkPct(50, { planPct: 80, overPct: 20 })).toBe(40);
  });

  it("clamps to the track", () => {
    expect(spendHeroTodayMarkPct(140, { planPct: 50, overPct: 0 })).toBe(100);
  });
});

describe("spendMonthStripBars", () => {
  const series = [
    { month: 1, label: "Jan", actual: 50, planned: 100 },
    { month: 2, label: "Feb", actual: 200, planned: 100 },
    { month: 3, label: "Mar", actual: 0, planned: 0 },
  ];

  it("puts every month on the year's largest actual or plan", () => {
    const bars = spendMonthStripBars(series, new Set([1, 2]));
    expect(bars[0]).toMatchObject({ heightPct: 25, planPct: 50 });
    expect(bars[1]).toMatchObject({
      heightPct: 100,
      planPct: 50,
      overPlan: true,
    });
  });

  it("keeps months without data flat and without a plan tick", () => {
    const bars = spendMonthStripBars(series, new Set([1, 2]));
    expect(bars[2]).toMatchObject({
      heightPct: 0,
      planPct: null,
      hasData: false,
    });
  });

  it("stays flat for a year with nothing booked or planned", () => {
    const bars = spendMonthStripBars(series, new Set());
    expect(bars.every((bar) => bar.heightPct === 0)).toBe(true);
  });
});

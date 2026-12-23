import { describe, expect, it } from "vitest";
import { priceHistoryStorageSymbol } from "@/lib/captain/pricing/price-lookup-shared";
import type { ShowcaseClose } from "./showcase-live-marks";
import { SHOWCASE_PEOPLE } from "./showcase-tenant-config";
import { buildShowcasePlan } from "./showcase-tenant-plan";
import {
  computeShowcaseCurveRealism,
  replayShowcaseSnapshots,
  SHOWCASE_MAX_DAILY_JUMP_PCT,
  showcaseCurveRealismProblems,
  showcaseDailyTapeProblems,
  showcaseHouseholdDaily,
  showcaseReplayDates,
} from "./showcase-tenant-replay";

const NOW = new Date("2027-01-05T10:00:00.000Z");
const TODAY = "2027-01-05";

function syntheticCloses(
  plan: ReturnType<typeof buildShowcasePlan>,
): Map<string, ShowcaseClose[]> {
  const out = new Map<string, ShowcaseClose[]>();
  const dates = showcaseReplayDates("2025-12-31", TODAY);
  plan.holdings.forEach((holding, n) => {
    if (holding.quoteMode === "statement") return;
    const key = priceHistoryStorageSymbol(holding);
    if (out.has(key)) return;
    out.set(
      key,
      dates.map((date, i) => ({
        date,
        close:
          holding.price *
          (0.8 + (0.2 * i) / dates.length) *
          (1 + 0.03 * Math.sin(i / (3 + n))),
      })),
    );
  });
  return out;
}

describe("showcase daily replay", () => {
  const plan = buildShowcasePlan(NOW);
  const tape = showcaseHouseholdDaily(plan.snapshots);

  it("writes one point per day over the year", () => {
    const dates = tape.map((row) => row.date);
    expect(dates.length).toBeGreaterThanOrEqual(365);
    expect(new Set(dates).size).toBe(dates.length);
    expect(
      showcaseDailyTapeProblems(plan.snapshots, SHOWCASE_MAX_DAILY_JUMP_PCT),
    ).toEqual([]);
  });

  it("goes down on many days and ends higher than it starts", () => {
    const down = tape.filter(
      (row, i) => i > 0 && row.totalCents < (tape[i - 1]?.totalCents ?? 0),
    );
    expect(down.length).toBeGreaterThanOrEqual(60);
    expect(tape.at(-1)?.totalCents ?? 0).toBeGreaterThan(
      tape[0]?.totalCents ?? 0,
    );
  });

  it("shows a cash step on salary days", () => {
    const salaryDates = [
      ...new Set(
        plan.bookings
          .filter(
            (row) => row.flow === "income" && row.category.startsWith("Salary"),
          )
          .map((row) => row.date),
      ),
    ].filter((date) => date <= "2026-12-31");
    expect(salaryDates.length).toBeGreaterThanOrEqual(12);
    const cashOn = new Map<string, number>();
    for (const row of plan.snapshots)
      cashOn.set(row.date, (cashOn.get(row.date) ?? 0) + row.cashCents);
    const steps = salaryDates.filter((date) => {
      const prev = new Date(`${date}T00:00:00Z`);
      prev.setUTCDate(prev.getUTCDate() - 1);
      const before = cashOn.get(prev.toISOString().slice(0, 10));
      return before != null && (cashOn.get(date) ?? 0) - before > 100_000;
    });
    expect(steps.length).toBeGreaterThanOrEqual(10);
  });

  it("ends within 1% of the live-price point on stored closes to today", () => {
    const closes = syntheticCloses(plan);
    const snaps = replayShowcaseSnapshots({ ...plan, closes, end: TODAY });
    const days = showcaseHouseholdDaily(snaps);
    expect(days.at(-1)?.date).toBe(TODAY);
    let live = 0;
    for (const holding of plan.holdings) {
      const bars = closes.get(priceHistoryStorageSymbol(holding));
      const price =
        holding.quoteMode === "statement" || !bars
          ? holding.price
          : (bars.at(-1)?.close ?? 0);
      live += Math.round(holding.quantity * price * 100);
    }
    for (const row of plan.accounts) {
      if (row.accountType === "bank_cash" || row.accountType === "credit_card")
        live += row.endingCents ?? 0;
    }
    const last = days.at(-1)?.totalCents ?? 0;
    expect(Math.abs(last - live) / live).toBeLessThan(0.01);
    expect(
      showcaseDailyTapeProblems(snaps, SHOWCASE_MAX_DAILY_JUMP_PCT),
    ).toEqual([]);
  });

  it("ends on the book marks, keeps the 206k identity, and reruns the same", () => {
    let book = 0;
    for (const row of plan.holdings) book += row.valueCents;
    for (const row of plan.accounts) {
      if (row.accountType === "bank_cash" || row.accountType === "credit_card")
        book += row.endingCents ?? 0;
    }
    const clockDay =
      tape.find((row) => row.date === "2026-12-31")?.totalCents ?? 0;
    expect(Math.abs(clockDay - book) / book).toBeLessThan(0.01);
    expect(plan.netWorthCents).toBe(20_600_000);
    expect(buildShowcasePlan(NOW).snapshots).toEqual(plan.snapshots);
  });

  it("enforces curve realism, regular monthly income, and irregular spending", () => {
    const metrics = computeShowcaseCurveRealism(plan);
    expect(showcaseCurveRealismProblems(plan)).toEqual([]);
    expect(metrics.meanAdjacentMonthDeltaCorr).toBeLessThanOrEqual(0.3);
    expect(metrics.medianAdjacentMonthDeltaCorr).toBeLessThanOrEqual(0.35);
    expect(metrics.maxUnexplainedDailyJumpPct).toBeLessThanOrEqual(3.0);
    expect(metrics.exactRepeatMonthPairs).toBe(0);
    expect(metrics.negativeMonthsCount).toBeGreaterThanOrEqual(3);
    // Income stays very regular (CV === 0), while spending is clearly irregular.
    expect(metrics.recurringIncomeMonthlyCv).toBe(0);
    expect(metrics.monthlySpendCv).toBeGreaterThanOrEqual(0.12);
    expect(
      metrics.monthlySpendMaxCents / metrics.monthlySpendMinCents,
    ).toBeGreaterThanOrEqual(1.4);
    expect(metrics.skippingCategoriesCount).toBeGreaterThanOrEqual(4);
  });

  it("puts writer-gated rows under a non-viewer owner", () => {
    const viewer = (key: keyof typeof SHOWCASE_PEOPLE) =>
      SHOWCASE_PEOPLE[key].role === "viewer";
    // 0195: savings_goals insert needs owner/member. cash_wallet_links: keep writers too.
    expect(
      plan.goals.filter((row) => viewer(row.owner)).map((row) => row.name),
    ).toEqual([]);
    expect(
      plan.cashLinks.filter((row) => viewer(row.owner)).map((row) => row.id),
    ).toEqual([]);
  });
});

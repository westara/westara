import { describe, expect, it } from "vitest";

import {
  BRIDGE_PLAN_GAUGE_TAIL_KEY,
  BRIDGE_PLAN_GAUGE_TAIL_TONE,
  bridgePlanGaugePoint,
  buildBridgePlanGauge,
} from "./bridge-plan-gauge-shared";

/** The website's sample household: 2.914,60 € of a 3.200 € plan. */
const SAMPLE_MIX = [
  { category: "Wohnen", weightPct: 41.2 },
  { category: "Lebensmittel", weightPct: 22.3 },
  { category: "Mobilität", weightPct: 13.9 },
  { category: "Versicherungen", weightPct: 9.6 },
  { category: "Freizeit", weightPct: 7.1 },
];

function ringEnd(parts: { start: number; length: number }[]): number {
  const last = parts[parts.length - 1];
  return last ? last.start + last.length : 0;
}

describe("buildBridgePlanGauge", () => {
  it("within plan: categories fill the spent share, largest first, the rest is room", () => {
    const gauge = buildBridgePlanGauge({
      expenseActual: 2914.6,
      expensePlanned: 3200,
      spendGravity: SAMPLE_MIX,
    });
    expect(gauge).not.toBeNull();
    if (!gauge) return;
    expect(Math.round(gauge.share * 100)).toBe(91);
    expect(gauge.room).toBeCloseTo(285.4, 2);
    expect(gauge.end).toBeCloseTo(2914.6 / 3200, 6);
    expect(ringEnd(gauge.parts)).toBeCloseTo(gauge.end, 6);
    // Segments touch end to end.
    for (let i = 1; i < gauge.parts.length; i++) {
      const prev = gauge.parts[i - 1];
      expect(gauge.parts[i].start).toBeCloseTo(prev.start + prev.length, 9);
    }
    expect(gauge.parts.map((part) => part.key).slice(0, 4)).toEqual([
      "Wohnen",
      "Lebensmittel",
      "Mobilität",
      "Versicherungen",
    ]);
    expect(gauge.parts[0].length).toBeCloseTo(0.412 * gauge.end, 3);
  });

  it("groups the fifth category and unlisted spend into one tail tone", () => {
    const gauge = buildBridgePlanGauge({
      expenseActual: 2914.6,
      expensePlanned: 3200,
      spendGravity: SAMPLE_MIX,
    });
    if (!gauge) throw new Error("expected a gauge");
    const tail = gauge.parts[gauge.parts.length - 1];
    expect(gauge.parts).toHaveLength(5);
    expect(tail.key).toBe(BRIDGE_PLAN_GAUGE_TAIL_KEY);
    expect(tail.tone).toBe(BRIDGE_PLAN_GAUGE_TAIL_TONE);
    // Freizeit 7.1 % + the 5.9 % beyond the top list.
    expect(tail.length).toBeCloseTo(0.13 * gauge.end, 3);
    expect(gauge.parts.map((part) => part.tone)).toEqual([0, 1, 2, 3, 4]);
  });

  it("over plan: categories fill the whole ring scaled down, no room", () => {
    const gauge = buildBridgePlanGauge({
      expenseActual: 3840,
      expensePlanned: 3200,
      spendGravity: [
        { category: "Wohnen", weightPct: 60 },
        { category: "Lebensmittel", weightPct: 40 },
      ],
    });
    if (!gauge) throw new Error("expected a gauge");
    expect(gauge.share).toBeCloseTo(1.2, 6);
    expect(gauge.room).toBeNull();
    expect(gauge.end).toBe(1);
    expect(ringEnd(gauge.parts)).toBeCloseTo(1, 9);
    expect(gauge.parts[0].length).toBeCloseTo(0.6, 6);
  });

  it("exactly at plan: full ring, no room", () => {
    const gauge = buildBridgePlanGauge({
      expenseActual: 3200,
      expensePlanned: 3200,
      spendGravity: [{ category: "Wohnen", weightPct: 100 }],
    });
    expect(gauge?.room).toBeNull();
    expect(gauge?.end).toBe(1);
  });

  it("no plan: no gauge", () => {
    expect(
      buildBridgePlanGauge({
        expenseActual: 500,
        expensePlanned: 0,
        spendGravity: SAMPLE_MIX,
      }),
    ).toBeNull();
    expect(
      buildBridgePlanGauge({
        expenseActual: 500,
        expensePlanned: Number.NaN,
        spendGravity: SAMPLE_MIX,
      }),
    ).toBeNull();
  });

  it("no spending yet: empty ring, the full plan is room", () => {
    const gauge = buildBridgePlanGauge({
      expenseActual: 0,
      expensePlanned: 3200,
      spendGravity: [],
    });
    expect(gauge).toEqual({ share: 0, parts: [], end: 0, room: 3200 });
  });

  it("spending without a category mix: one gold segment", () => {
    const gauge = buildBridgePlanGauge({
      expenseActual: 800,
      expensePlanned: 3200,
      spendGravity: [],
    });
    expect(gauge?.parts).toEqual([
      { key: "__spend", start: 0, length: 0.25, tone: 0 },
    ]);
    expect(gauge?.room).toBe(2400);
  });

  it("reads signed spend and plan as magnitudes", () => {
    const gauge = buildBridgePlanGauge({
      expenseActual: -1600,
      expensePlanned: -3200,
      spendGravity: [{ category: "Wohnen", weightPct: 100 }],
    });
    expect(gauge?.share).toBe(0.5);
    expect(gauge?.room).toBe(1600);
  });

  it("rounded weights over 100 % still end at the spent share", () => {
    const gauge = buildBridgePlanGauge({
      expenseActual: 1000,
      expensePlanned: 2000,
      spendGravity: [
        { category: "a", weightPct: 33.4 },
        { category: "b", weightPct: 33.4 },
        { category: "c", weightPct: 33.4 },
      ],
    });
    if (!gauge) throw new Error("expected a gauge");
    expect(gauge.parts).toHaveLength(3);
    expect(ringEnd(gauge.parts)).toBeCloseTo(0.5, 9);
  });

  it("skips zero and negative weights", () => {
    const gauge = buildBridgePlanGauge({
      expenseActual: 1000,
      expensePlanned: 2000,
      spendGravity: [
        { category: "a", weightPct: 100 },
        { category: "b", weightPct: 0 },
        { category: "c", weightPct: -5 },
      ],
    });
    expect(gauge?.parts.map((part) => part.key)).toEqual(["a"]);
  });

  it("carries cent-exact category amounts and exact tail remainder when categoryActuals are supplied", () => {
    const gauge = buildBridgePlanGauge({
      expenseActual: 8558.64,
      expensePlanned: 9697.05,
      spendGravity: [
        { category: "Rent", weightPct: 33.8 },
        { category: "Traveling", weightPct: 14.2 },
        { category: "Groceries", weightPct: 12.7 },
        { category: "Subscriptions", weightPct: 8.1 },
        { category: "Dining", weightPct: 6.0 },
      ],
      categoryActuals: [
        { category: "Rent", actual: 2890.0 },
        { category: "Traveling", actual: 1214.56 },
        { category: "Groceries", actual: 1084.2 },
        { category: "Subscriptions", actual: 691.42 },
      ],
    });
    if (!gauge) throw new Error("expected a gauge");
    const byKey = Object.fromEntries(gauge.parts.map((p) => [p.key, p.amount]));
    expect(byKey.Rent).toBe(2890);
    expect(byKey.Traveling).toBe(1214.56);
    expect(byKey.Groceries).toBe(1084.2);
    expect(byKey.Subscriptions).toBe(691.42);
    expect(byKey[BRIDGE_PLAN_GAUGE_TAIL_KEY]).toBe(2678.46);
  });

  it("ignores negative refunds, aggregates duplicates, and avoids fake 0 € tail amounts", () => {
    const gauge = buildBridgePlanGauge({
      expenseActual: 1000,
      expensePlanned: 2000,
      spendGravity: [
        { category: "Rent", weightPct: 50 },
        { category: "rent", weightPct: 10 },
        { category: "RefundCat", weightPct: 15 },
      ],
      categoryActuals: [
        { category: "Rent", actual: 700 },
        { category: "rent", actual: 400 },
        { category: "RefundCat", actual: -50 },
      ],
    });
    if (!gauge) throw new Error("expected a gauge");
    const byKey = Object.fromEntries(gauge.parts.map((p) => [p.key, p.amount]));
    expect(
      gauge.parts.filter((p) => p.key.toLowerCase() === "rent"),
    ).toHaveLength(1);
    expect(byKey.Rent).toBe(1100);
    expect(byKey.RefundCat).toBeUndefined();
    expect(byKey[BRIDGE_PLAN_GAUGE_TAIL_KEY]).toBeUndefined();
  });
});

describe("bridgePlanGaugePoint", () => {
  it("runs from the left end over the top to the right end", () => {
    const left = bridgePlanGaugePoint(0, 52);
    const top = bridgePlanGaugePoint(0.5, 52);
    const right = bridgePlanGaugePoint(1, 52);
    expect(left.x).toBeCloseTo(8);
    expect(left.y).toBeCloseTo(60);
    expect(top.x).toBeCloseTo(60);
    expect(top.y).toBeCloseTo(8);
    expect(right.x).toBeCloseTo(112);
    expect(right.y).toBeCloseTo(60);
    expect(bridgePlanGaugePoint(2, 52)).toEqual(right);
  });
});

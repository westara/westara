import { describe, expect, it } from "vitest";

import {
  BRIDGE_HOUSEHOLD_GAUGE_CAP,
  bridgeHouseholdHeroArcs,
  bridgeHouseholdHeroModel,
  bridgeHouseholdNetTone,
} from "@/lib/captain/bridge/bridge-household-hero-shared";

describe("bridgeHouseholdHeroModel (Haushalt hero, mockup E)", () => {
  it("scales Einnahmen and Ausgaben to the larger of the two", () => {
    const model = bridgeHouseholdHeroModel({ income: 2000, spend: 4000 });
    expect(model.incomePct).toBe(50);
    expect(model.spendPct).toBe(100);
    expect(model.plan).toBeNull();
  });

  it("reads signs as magnitudes and survives an empty month", () => {
    expect(bridgeHouseholdHeroModel({ income: -300, spend: 0 }).incomePct).toBe(
      100,
    );
    const empty = bridgeHouseholdHeroModel({ income: 0, spend: 0 });
    expect([empty.incomePct, empty.spendPct]).toEqual([0, 0]);
  });

  it("within plan: the plan mark, room left, nothing over", () => {
    const { plan } = bridgeHouseholdHeroModel({
      income: 5000,
      spend: 3000,
      planned: 4000,
    });
    expect(plan?.share).toBeCloseTo(0.75, 9);
    expect(plan?.planMark).toBeCloseTo(1 / BRIDGE_HOUSEHOLD_GAUGE_CAP, 9);
    expect(plan?.room).toBe(1000);
    expect(plan?.over).toBe(0);
  });

  it("over plan: the money past the plan, and the share is not clamped", () => {
    const over = bridgeHouseholdHeroModel({
      income: 0,
      spend: 4400,
      planned: 4000,
    }).plan;
    expect(over?.over).toBe(400);
    expect(over?.room).toBe(0);
    const far = bridgeHouseholdHeroModel({
      income: 0,
      spend: 9000,
      planned: 4000,
    }).plan;
    // 225 % is shown as „225 %“; the ring stops at its end (see the arcs).
    expect(far?.share).toBeCloseTo(2.25, 9);
    expect(far?.planMark).toBeCloseTo(1 / BRIDGE_HOUSEHOLD_GAUGE_CAP, 9);
  });
});

describe("bridgeHouseholdHeroArcs (the website's ring, kept warm)", () => {
  const parts = (end: number) => [
    { key: "Miete", start: 0, length: end * 0.6, tone: 0 },
    { key: "__rest", start: end * 0.6, length: end * 0.4, tone: 4 },
  ];

  it("within plan: categories end at the spending, green closes to the mark", () => {
    const arcs = bridgeHouseholdHeroArcs({
      share: 0.5,
      end: 0.5,
      parts: parts(0.5),
    });
    const spent = 0.5 / BRIDGE_HOUSEHOLD_GAUGE_CAP;
    const last = arcs.parts[arcs.parts.length - 1];
    expect((last?.start ?? 0) + (last?.length ?? 0)).toBeCloseTo(spent, 9);
    expect(arcs.room?.start).toBeCloseTo(spent, 9);
    expect((arcs.room?.start ?? 0) + (arcs.room?.length ?? 0)).toBeCloseTo(
      arcs.planMark,
      9,
    );
    expect(arcs.over).toBeNull();
  });

  it("over plan: no green; the stretch past the mark is hatched", () => {
    const arcs = bridgeHouseholdHeroArcs({
      share: 1.1,
      end: 1,
      parts: parts(1),
    });
    expect(arcs.room).toBeNull();
    expect(arcs.over?.start).toBeCloseTo(arcs.planMark, 9);
    expect(arcs.over?.length).toBeCloseTo(0.1 / BRIDGE_HOUSEHOLD_GAUGE_CAP, 9);
    // The categories still run end to end, through the hatched stretch.
    const last = arcs.parts[arcs.parts.length - 1];
    expect((last?.start ?? 0) + (last?.length ?? 0)).toBeCloseTo(
      1.1 / BRIDGE_HOUSEHOLD_GAUGE_CAP,
      9,
    );
    // A far overspend (225 %) stops at the ring's end.
    const far = bridgeHouseholdHeroArcs({
      share: 2.25,
      end: 1,
      parts: parts(1),
    });
    expect((far.over?.start ?? 0) + (far.over?.length ?? 0)).toBeCloseTo(1, 9);
  });

  it("draws nothing for an empty month and keeps the tone order", () => {
    const empty = bridgeHouseholdHeroArcs({ share: 0, end: 0, parts: [] });
    expect(empty.parts).toEqual([]);
    expect(empty.over).toBeNull();
    const arcs = bridgeHouseholdHeroArcs({
      share: 0.8,
      end: 0.8,
      parts: parts(0.8),
    });
    expect(arcs.parts.map((part) => part.tone)).toEqual([0, 4]);
  });
});

describe("bridgeHouseholdNetTone (no alarm red)", () => {
  it("keeps an open month in ink, whatever the sign", () => {
    for (const net of [-6890, 0, 420]) {
      expect(
        bridgeHouseholdNetTone({
          net,
          monthClosed: false,
          amountsHidden: false,
        }),
      ).toBeUndefined();
    }
  });

  it("gives a closed month Vermögen's gain or loss tone", () => {
    expect(
      bridgeHouseholdNetTone({
        net: -5106,
        monthClosed: true,
        amountsHidden: false,
      }),
    ).toBe("loss");
    expect(
      bridgeHouseholdNetTone({
        net: 310,
        monthClosed: true,
        amountsHidden: false,
      }),
    ).toBe("gain");
    expect(
      bridgeHouseholdNetTone({
        net: 0,
        monthClosed: true,
        amountsHidden: false,
      }),
    ).toBeUndefined();
  });

  it("carries no tone while amounts are hidden", () => {
    expect(
      bridgeHouseholdNetTone({
        net: -5106,
        monthClosed: true,
        amountsHidden: true,
      }),
    ).toBeUndefined();
  });
});

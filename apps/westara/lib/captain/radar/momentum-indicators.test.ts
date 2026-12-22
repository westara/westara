import { describe, expect, it } from "vitest";

import {
  compute52wStrength,
  computeCompositeScore,
  computeMACD,
  computeMomentumFromCloses,
  computeRSI,
  scoreToSignal,
} from "@/lib/captain/radar/momentum-indicators";

function risingCloses(count: number, start = 100, step = 1): number[] {
  return Array.from({ length: count }, (_, i) => start + i * step);
}

function flatCloses(count: number, value = 100): number[] {
  return Array.from({ length: count }, () => value);
}

describe("momentum-indicators", () => {
  it("scoreToSignal thresholds match spec", () => {
    expect(scoreToSignal(82)).toBe("strong");
    expect(scoreToSignal(70)).toBe("strong");
    expect(scoreToSignal(55)).toBe("neutral");
    expect(scoreToSignal(40)).toBe("neutral");
    expect(scoreToSignal(25)).toBe("weak");
  });

  it("RSI trends high on sustained uptrend", () => {
    const rsi = computeRSI(risingCloses(40));
    expect(rsi).not.toBeNull();
    expect(rsi ?? Number.NaN).toBeGreaterThan(70);
  });

  it("RSI near 50 on flat prices", () => {
    const rsi = computeRSI(flatCloses(40));
    expect(rsi).not.toBeNull();
    expect(rsi ?? Number.NaN).toBeGreaterThan(45);
    expect(rsi ?? Number.NaN).toBeLessThan(55);
  });

  it("52w strength at top of range when at 52w high", () => {
    const closes = risingCloses(60);
    const strength = compute52wStrength(closes);
    expect(strength).not.toBeNull();
    expect(strength ?? Number.NaN).toBeGreaterThan(95);
  });

  it("MACD histogram positive in uptrend", () => {
    const macd = computeMACD(risingCloses(60, 50, 0.8));
    expect(macd).not.toBeNull();
    expect(macd?.histogram).toBeGreaterThan(0);
  });

  it("composite score weights blend indicators", () => {
    const score = computeCompositeScore(80, 2, 90, {
      rsi: 0.3,
      macd: 0.3,
      strength_52w: 0.4,
    });
    expect(score).toBeGreaterThan(60);
    expect(score).toBeLessThanOrEqual(100);
  });

  it("computeMomentumFromCloses returns full result", () => {
    const result = computeMomentumFromCloses(risingCloses(80, 100, 0.5));
    expect(result).not.toBeNull();
    expect(result?.compositeScore).toBeGreaterThan(50);
    expect(result?.signal).toBe("strong");
    expect(result?.rsi14).toBeGreaterThan(0);
  });
});

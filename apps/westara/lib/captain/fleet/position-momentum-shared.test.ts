import { describe, expect, it } from "vitest";

import {
  macdMomentumHint,
  macdMomentumTone,
  momentumSignalLabel,
  rsiMomentumHint,
  rsiMomentumTone,
  strength52wMomentumHint,
  strength52wMomentumTone,
} from "@/lib/captain/fleet/position-momentum-shared";

describe("position-momentum-shared", () => {
  it("labels missing score as radar prompt", () => {
    expect(
      momentumSignalLabel({
        score: null,
        signal: null,
        rsi14: null,
        macd: null,
        macdSignal: null,
        strength52w: null,
      }),
    ).toBe("Run Scan in Radar");
  });

  it("classifies RSI tones", () => {
    expect(rsiMomentumTone(75)).toBe("warm");
    expect(rsiMomentumTone(25)).toBe("cool");
    expect(rsiMomentumTone(50)).toBe("neutral");
    expect(rsiMomentumHint(75)).toBe("Overbought");
  });

  it("classifies MACD tones", () => {
    expect(macdMomentumTone(0.5, 0.3)).toBe("gold");
    expect(macdMomentumTone(0.1, 0.3)).toBe("warm");
    expect(macdMomentumHint(0.5, 0.3)).toBe("Above signal");
  });

  it("classifies 52w strength", () => {
    expect(strength52wMomentumTone(80)).toBe("gold");
    expect(strength52wMomentumTone(30)).toBe("warm");
    expect(strength52wMomentumHint(80)).toBe("Near highs");
  });
});

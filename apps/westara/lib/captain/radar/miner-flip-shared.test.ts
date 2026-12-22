import { describe, expect, it } from "vitest";

import {
  detectMinerFlip,
  isMinerSymbol,
} from "@/lib/captain/radar/miner-flip-shared";

describe("miner-flip", () => {
  it("identifies miner tickers", () => {
    expect(isMinerSymbol("RIOT")).toBe(true);
    expect(isMinerSymbol("AAPL")).toBe(false);
  });

  it("flags divergence from BTC", () => {
    expect(detectMinerFlip("RIOT", 45, 78)).toBe(true);
    expect(detectMinerFlip("RIOT", 72, 78)).toBe(false);
    expect(detectMinerFlip("AAPL", 30, 80)).toBe(false);
  });
});

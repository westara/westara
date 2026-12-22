import { describe, expect, it } from "vitest";
import {
  IBKR_FLEX_SEND_MIN_MS,
  ibkrFlexSendPaceWaitMs,
} from "@/lib/captain/ibkr-connect/ibkr-flex-pace-shared";

describe("ibkr flex SendRequest pace", () => {
  it("waits 1s after the last SendRequest", () => {
    const paced = ibkrFlexSendPaceWaitMs({
      nowMs: 5_000,
      recentSendMs: [4_400],
    });
    expect(paced.waitMs).toBe(IBKR_FLEX_SEND_MIN_MS - 600);
    expect(paced.nextStamps.at(-1)).toBe(5_000 + paced.waitMs);
  });

  it("waits out a 10/min window", () => {
    const stamps = Array.from({ length: 10 }, (_, i) => 1_000 + i * 1_000);
    const paced = ibkrFlexSendPaceWaitMs({
      nowMs: 10_500,
      recentSendMs: stamps,
    });
    expect(paced.waitMs).toBeGreaterThanOrEqual(50_500);
  });
});

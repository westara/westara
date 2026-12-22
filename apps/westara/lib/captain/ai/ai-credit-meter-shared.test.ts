import { describe, expect, it } from "vitest";

import { aiCreditMeterNote } from "@/lib/captain/ai/ai-credit-meter-shared";

describe("aiCreditMeterNote", () => {
  it("is quiet below 80 percent", () => {
    expect(aiCreditMeterNote({ used: 159, limit: 200, remaining: 41 })).toBe(
      null,
    );
  });

  it("notes 80 percent before the allowance is gone", () => {
    expect(aiCreditMeterNote({ used: 160, limit: 200, remaining: 40 })).toBe(
      "80",
    );
  });

  it("notes 100 percent when nothing remains", () => {
    expect(aiCreditMeterNote({ used: 200, limit: 200, remaining: 0 })).toBe(
      "100",
    );
    expect(aiCreditMeterNote({ used: 201, limit: 200, remaining: 0 })).toBe(
      "100",
    );
  });
});

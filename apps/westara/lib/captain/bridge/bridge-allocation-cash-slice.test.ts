import { describe, expect, it } from "vitest";
import { withoutNonPositiveCashSlice } from "@/lib/captain/bridge/bridge-allocation-class-shared";

describe("withoutNonPositiveCashSlice", () => {
  it("drops only a cash slice at or below 0", () => {
    const slices = [
      { key: "stocks", value: 100 },
      { key: "cash", value: -80 },
      { key: "crypto", value: 0 },
      { key: "other", value: -5 },
    ];
    expect(withoutNonPositiveCashSlice(slices).map((s) => s.key)).toEqual([
      "stocks",
      "crypto",
      "other",
    ]);
    expect(
      withoutNonPositiveCashSlice([{ key: "cash", value: 10 }]),
    ).toHaveLength(1);
  });
});

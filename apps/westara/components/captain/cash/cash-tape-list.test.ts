import { describe, expect, it } from "vitest";

import {
  cashTapeBucket,
  cashTapeDayNet,
  cashTapeHasBothSides,
  cashTapeMatches,
  cashTapePreviewGroups,
} from "@/components/captain/cash/cash-tape-list-shared";

describe("cash tape list", () => {
  it("treats opening and positive rows as in, spends as out, and the plug as a note", () => {
    expect(cashTapeBucket({ origin: "opening", signed: 20 })).toBe("in");
    expect(cashTapeBucket({ origin: "in", signed: 50 })).toBe("in");
    expect(cashTapeBucket({ origin: "spent", signed: -8 })).toBe("out");
    expect(cashTapeBucket({ origin: "plug", signed: 3 })).toBe("note");
    expect(cashTapeMatches({ origin: "plug", signed: 3 }, "in")).toBe(false);
    expect(cashTapeMatches({ origin: "spent", signed: -8 }, "out")).toBe(true);
    expect(cashTapeMatches({ origin: "plug", signed: 3 }, "all")).toBe(true);
  });

  it("offers a filter only when money both arrived and left", () => {
    expect(
      cashTapeHasBothSides([
        { origin: "in", signed: 40 },
        { origin: "plug", signed: 1 },
      ]),
    ).toBe(false);
    expect(
      cashTapeHasBothSides([
        { origin: "in", signed: 40 },
        { origin: "out", signed: -4 },
      ]),
    ).toBe(true);
  });

  it("sums a day without the plug", () => {
    expect(
      cashTapeDayNet([
        { origin: "spent", signed: -8.4 },
        { origin: "in", signed: 50 },
        { origin: "plug", signed: 12 },
      ]),
    ).toBe(41.6);
    expect(cashTapeDayNet([{ origin: "plug", signed: 12 }])).toBeNull();
  });

  it("keeps a week on screen and counts the days still folded", () => {
    const days = ["a", "b", "c", "d", "e", "f", "g", "h", "i"];
    expect(cashTapePreviewGroups(days, false).hidden).toBe(2);
    expect(cashTapePreviewGroups(days, false).visible).toEqual([
      "a",
      "b",
      "c",
      "d",
      "e",
      "f",
      "g",
    ]);
    expect(cashTapePreviewGroups(days, true).hidden).toBe(0);
    expect(cashTapePreviewGroups(["a", "b"], false).hidden).toBe(0);
  });
});

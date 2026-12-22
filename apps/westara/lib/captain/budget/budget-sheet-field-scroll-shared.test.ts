import { describe, expect, it } from "vitest";

import { sheetFieldScrollDelta } from "@/lib/captain/budget/budget-sheet-field-scroll-shared";

describe("sheetFieldScrollDelta", () => {
  const scroller = { scrollerTop: 100, scrollerBottom: 400 };

  it("stays put when the field is inside the scroller", () => {
    expect(
      sheetFieldScrollDelta({
        ...scroller,
        fieldTop: 140,
        fieldBottom: 200,
      }),
    ).toBe(0);
  });

  it("scrolls down when the field sits under the visible bottom", () => {
    expect(
      sheetFieldScrollDelta({
        ...scroller,
        fieldTop: 360,
        fieldBottom: 440,
      }),
    ).toBe(52);
  });

  it("scrolls up when the field sits above the visible top", () => {
    expect(
      sheetFieldScrollDelta({
        ...scroller,
        fieldTop: 80,
        fieldBottom: 140,
      }),
    ).toBe(-32);
  });

  it("keeps the bottom edge when the field is taller than the scroller", () => {
    expect(
      sheetFieldScrollDelta({
        ...scroller,
        fieldTop: 40,
        fieldBottom: 520,
      }),
    ).toBe(132);
  });

  it("stays on the caret once a tall field is aligned", () => {
    expect(
      sheetFieldScrollDelta({
        ...scroller,
        fieldTop: -12,
        fieldBottom: 388,
      }),
    ).toBe(0);
  });
});

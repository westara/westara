import { describe, expect, it } from "vitest";

import {
  CALCULATOR_TABLE_FOLDED_ROWS,
  calculatorTableFoldedCount,
} from "./calculator-table-shared";

describe("calculatorTableFoldedCount", () => {
  it("does not fold short tables or hide only one or two rows", () => {
    expect(calculatorTableFoldedCount(5, -1)).toBeNull();
    expect(calculatorTableFoldedCount(12, -1)).toBeNull();
  });

  it("folds a long schedule to the first ten rows", () => {
    expect(calculatorTableFoldedCount(13, -1)).toBe(
      CALCULATOR_TABLE_FOLDED_ROWS,
    );
    expect(calculatorTableFoldedCount(25, 3)).toBe(10);
  });

  it("keeps a highlighted row past ten in view", () => {
    // Fixed rate ends in year 15 of 25 (index 14).
    expect(calculatorTableFoldedCount(25, 14)).toBe(15);
  });

  it("does not fold when the highlight leaves only one or two rows hidden", () => {
    expect(calculatorTableFoldedCount(25, 23)).toBeNull();
    expect(calculatorTableFoldedCount(25, 21)).toBe(22);
  });
});

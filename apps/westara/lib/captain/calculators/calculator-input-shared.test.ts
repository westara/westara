import { describe, expect, it } from "vitest";

import {
  parseCalculatorAmount,
  parseCalculatorNumber,
} from "@/lib/captain/calculators/calculator-input-shared";
import { parseGermanNumberInput } from "@/lib/captain/core/number-input-shared";

describe("parseCalculatorAmount", () => {
  it("reads the grouped value the money field writes back on blur", () => {
    expect(parseCalculatorAmount("36.000")).toBe(36_000);
    expect(parseCalculatorAmount("200.000")).toBe(200_000);
    expect(parseCalculatorAmount("1.234.567")).toBe(1_234_567);
  });

  it("was a thousand times too small with the plain number parser", () => {
    // The FIRE panel read its money fields this way before this fix.
    expect(parseGermanNumberInput("36.000")).toBe(36);
    expect(parseCalculatorAmount("36.000")).not.toBe(36);
  });

  it("reads ungrouped and decimal amounts as typed", () => {
    expect(parseCalculatorAmount("6000")).toBe(6000);
    expect(parseCalculatorAmount("1.234,56")).toBe(1234.56);
    expect(parseCalculatorAmount("0")).toBe(0);
  });

  it("leaves an empty field empty", () => {
    expect(parseCalculatorAmount("")).toBeNull();
  });
});

describe("parseCalculatorNumber", () => {
  it("reads a comma as the decimal mark", () => {
    expect(parseCalculatorNumber("7,45")).toBe(7.45);
    expect(parseCalculatorNumber("4")).toBe(4);
    expect(parseCalculatorNumber("-2")).toBe(-2);
    expect(parseCalculatorNumber("")).toBeNull();
  });
});

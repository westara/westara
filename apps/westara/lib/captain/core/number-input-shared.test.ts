import { describe, expect, it } from "vitest";

import {
  formatGermanNumberString,
  formatNumberForGermanInput,
  parseGermanMoneyInput,
  parseGermanNumberInput,
  parseGermanPriceInput,
  parseGermanShareQuantity,
  parseNumber,
  parseSignedGermanMoneyInput,
  sanitizeGermanDecimalInput,
} from "@/lib/captain/core/number-input-shared";

describe("number-input-shared", () => {
  it("parses German and English numeric strings", () => {
    expect(parseNumber("€1.234,56")).toBeCloseTo(1234.56, 2);
    expect(parseNumber("32.500,00")).toBeCloseTo(32500, 2);
    expect(parseNumber("12,5")).toBeCloseTo(12.5, 2);
    expect(parseNumber("12.5")).toBeCloseTo(12.5, 2);
    expect(parseGermanNumberInput("")).toBeNull();
  });

  it("parses German broker share quantities with dot thousands", () => {
    expect(parseGermanShareQuantity("3.300")).toBe(3300);
    expect(parseGermanShareQuantity("10.000")).toBe(10000);
    expect(parseGermanShareQuantity("12,5")).toBeCloseTo(12.5, 2);
    expect(parseGermanShareQuantity("12.5")).toBeCloseTo(12.5, 2);
  });

  it("sanitizes decimal input while typing", () => {
    expect(sanitizeGermanDecimalInput("12,50")).toBe("12,50");
    expect(sanitizeGermanDecimalInput("12.5")).toBe("12.5");
    expect(sanitizeGermanDecimalInput("1.234,5")).toBe("1234,5");
    expect(sanitizeGermanDecimalInput("-12", { allowNegative: true })).toBe(
      "-12",
    );
  });

  it("formats numbers for German inputs", () => {
    expect(formatNumberForGermanInput(50000, { maxFractionDigits: 0 })).toBe(
      "50.000",
    );
    expect(
      formatNumberForGermanInput(1234.5, {
        maxFractionDigits: 2,
        trimTrailingZeros: true,
      }),
    ).toBe("1.234,5");
    expect(
      formatNumberForGermanInput(12, {
        maxFractionDigits: 2,
        minFractionDigits: 2,
      }),
    ).toBe("12,00");
  });

  it("parses German money with and without cents", () => {
    expect(parseGermanMoneyInput("12.345,60")).toBeCloseTo(12345.6, 2);
    expect(parseGermanMoneyInput("67.890,50")).toBeCloseTo(67890.5, 2);
    expect(parseGermanMoneyInput("12.345")).toBe(12345);
    expect(parseGermanMoneyInput("55.000")).toBe(55000);
  });

  it("does not treat 3-decimal penny prices as thousands", () => {
    expect(parseGermanMoneyInput("1.095")).toBe(1095);
    expect(parseGermanPriceInput("1.095")).toBeCloseTo(1.095, 3);
    expect(parseGermanPriceInput("1,095")).toBeCloseTo(1.095, 3);
    expect(parseGermanPriceInput("55.000")).toBe(55_000);
    expect(parseGermanPriceInput("2.717,00")).toBeCloseTo(2717, 2);
    expect(parseGermanPriceInput("91,64")).toBeCloseTo(91.64, 2);
    const formatted = formatNumberForGermanInput(1.095, {
      maxFractionDigits: 6,
      grouping: false,
      trimTrailingZeros: true,
    });
    expect(formatted).toBe("1,095");
    expect(parseGermanPriceInput(formatted)).toBeCloseTo(1.095, 3);
    expect(parseGermanNumberInput("1,059")).toBeCloseTo(1.059, 3);
    expect(
      formatGermanNumberString("1,059", {
        maxFractionDigits: 6,
        grouping: false,
        trimTrailingZeros: true,
      }),
    ).toBe("1,059");
    expect(
      formatGermanNumberString(
        "1,059",
        {
          maxFractionDigits: 6,
          grouping: false,
          trimTrailingZeros: true,
        },
        parseGermanPriceInput,
      ),
    ).toBe("1,059");
  });

  it("does not corrupt whole-euro amounts ≥ 1000 on edit (budget money path)", () => {
    // Grouped format is ambiguous for parseGermanNumberInput ("1.234" → 1.234).
    // Money fields must use parseGermanMoneyInput + preferably ungrouped format.
    const wholeEuros = 1234;
    const grouped = formatNumberForGermanInput(wholeEuros);
    expect(grouped).toBe("1.234");
    expect(parseGermanNumberInput(grouped)).toBeCloseTo(1.234, 3);
    expect(parseGermanMoneyInput(grouped)).toBe(1234);

    const ungrouped = formatNumberForGermanInput(wholeEuros, {
      maxFractionDigits: 2,
      minFractionDigits: 2,
      grouping: false,
    });
    expect(ungrouped).toBe("1234,00");
    expect(parseGermanMoneyInput(ungrouped)).toBe(1234);
  });

  it("formats stored strings for display", () => {
    expect(formatGermanNumberString("50000", { maxFractionDigits: 0 })).toBe(
      "50.000",
    );
    expect(
      formatGermanNumberString("12,5", {
        maxFractionDigits: 2,
        trimTrailingZeros: true,
      }),
    ).toBe("12,5");
  });
});

describe("parseSignedGermanMoneyInput", () => {
  it.each([
    ["3.214", 3214],
    ["1.250.000", 1_250_000],
    ["3214", 3214],
    ["3214,80", 3214.8],
    ["3.214,80", 3214.8],
    ["3,214.80", 3214.8],
    ["3,214", 3214],
    ["312,40", 312.4],
    ["0,05", 0.05],
  ])("reads %s the same with and without minus", (typed, amount) => {
    expect(parseSignedGermanMoneyInput(typed)).toBe(amount);
    expect(parseSignedGermanMoneyInput(typed)).toBe(
      parseGermanMoneyInput(typed),
    );
    for (const minus of ["-", "\u2212", "\u2013"]) {
      expect(parseSignedGermanMoneyInput(`${minus}${typed}`)).toBe(-amount);
    }
  });

  // No amount is written with a 0 in front of its thousands.
  it.each([
    ["0,125", 0.125],
    ["0.125", 0.125],
    ["0,500", 0.5],
    ["0.050", 0.05],
    ["0,5", 0.5],
  ])("reads %s as a decimal, not as thousands", (typed, amount) => {
    expect(parseGermanMoneyInput(typed)).toBe(amount);
    expect(parseSignedGermanMoneyInput(typed)).toBe(amount);
    expect(parseSignedGermanMoneyInput(`-${typed}`)).toBe(-amount);
  });

  it.each(["0.125.000", "0,125,000", "0.125,50"])(
    "refuses %s: a 0 in front of thousands",
    (typed) => {
      expect(parseGermanMoneyInput(typed)).toBeNull();
      expect(parseSignedGermanMoneyInput(`-${typed}`)).toBeNull();
    },
  );

  it("leaves parseNumber alone, which the file imports use", () => {
    expect(parseNumber("0,125")).toBe(125);
    expect(parseNumber("0.125")).toBe(0.125);
  });

  it("reads zero as 0, also with a minus", () => {
    expect(parseSignedGermanMoneyInput("0")).toBe(0);
    expect(parseSignedGermanMoneyInput("-0,00")).toBe(0);
  });

  it.each(["", " ", "-", "--5", "abc", "1.250.00"])("refuses %j", (typed) => {
    expect(parseSignedGermanMoneyInput(typed)).toBeNull();
  });
});

describe("negative money with ASCII and Unicode minus", () => {
  it("sanitize keeps the minus for ASCII, U+2212 and en dash (allowNegative)", () => {
    expect(sanitizeGermanDecimalInput("-123,45", { allowNegative: true })).toBe(
      "-123,45",
    );
    expect(
      sanitizeGermanDecimalInput("\u2212123,45", { allowNegative: true }),
    ).toBe("-123,45");
    expect(
      sanitizeGermanDecimalInput("\u2013123,45", { allowNegative: true }),
    ).toBe("-123,45");
  });

  it("pin: without allowNegative the minus is still dropped", () => {
    expect(sanitizeGermanDecimalInput("\u2212123,45")).toBe("123,45");
    expect(sanitizeGermanDecimalInput("-123,45")).toBe("123,45");
  });

  it("parse keeps the sign for ASCII and Unicode minus", () => {
    expect(parseGermanNumberInput("-123,45")).toBe(-123.45);
    expect(parseGermanNumberInput("\u2212123,45")).toBe(-123.45);
    expect(parseGermanNumberInput("\u2013678,90")).toBe(-678.9);
    expect(parseNumber("\u22121.234,50")).toBe(-1234.5);
  });
});

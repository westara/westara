import { describe, expect, it } from "vitest";

import {
  computeIsinCheckDigit,
  isinMatchesCheckDigit,
  parseChecksumIsin,
  parsePublishedIsin,
} from "@/lib/captain/pricing/isin-check-digit-shared";

describe("ISIN check digit", () => {
  it("accepts well-known ISINs", () => {
    expect(isinMatchesCheckDigit("US0378331005")).toBe(true);
    expect(isinMatchesCheckDigit("US7475251036")).toBe(true);
    expect(isinMatchesCheckDigit("DE0007164600")).toBe(true);
    expect(isinMatchesCheckDigit("US88262P1021")).toBe(true);
    expect(isinMatchesCheckDigit("us0378331005")).toBe(true);
  });

  it("rejects a flipped check digit", () => {
    expect(isinMatchesCheckDigit("US0378331006")).toBe(false);
    expect(isinMatchesCheckDigit("US7475251035")).toBe(false);
    expect(parseChecksumIsin("US0378331006")).toBeNull();
  });

  it("rejects non-ISIN shapes", () => {
    expect(isinMatchesCheckDigit("")).toBe(false);
    expect(isinMatchesCheckDigit("883121")).toBe(false);
    expect(isinMatchesCheckDigit("DE000716460")).toBe(false);
    expect(parsePublishedIsin("US0231351067")).toBe("US0231351067");
    expect(parsePublishedIsin("XXXTOPA2QGR3")).toBeNull();
    expect(parsePublishedIsin("XXXNVI918422")).toBeNull();
  });

  it("computes Apple's check digit as 5", () => {
    expect(computeIsinCheckDigit("US037833100")).toBe(5);
  });
});

import { describe, expect, it } from "vitest";

import {
  parseReceivableAmount,
  parseReceivableRate,
} from "@/lib/captain/receivables/receivable-form-shared";

describe("parseReceivableAmount", () => {
  it("reads a plain amount, German cents, and grouped euros", () => {
    expect(parseReceivableAmount("5000")).toBe(5000);
    expect(parseReceivableAmount("5000,00")).toBe(5000);
    expect(parseReceivableAmount("5.000,50")).toBe(5000.5);
    expect(parseReceivableAmount("5.000")).toBe(5000);
  });

  it("rejects blank, zero, and a third decimal", () => {
    expect(parseReceivableAmount("")).toBeNull();
    expect(parseReceivableAmount("0")).toBeNull();
    expect(parseReceivableAmount("5000,001")).toBeNull();
  });
});

describe("parseReceivableRate", () => {
  it("keeps a percent as a decimal, not a thousands group", () => {
    expect(parseReceivableRate("3,5")).toBe(3.5);
    expect(parseReceivableRate("3.50")).toBe(3.5);
    expect(parseReceivableRate("1,239")).toBeNull();
  });
});

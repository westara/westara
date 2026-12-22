import { describe, expect, it } from "vitest";
import { resolveDefaultAssetClassForSymbol } from "@/lib/captain/core/asset-class-shared";
import { cashSnapshotHostOk } from "@/lib/captain/import/cash-snapshot-host-shared";

describe("cashSnapshotHostOk (PR #69 S0)", () => {
  it("accepts bank_cash and credit_card for cash snapshots", () => {
    expect(cashSnapshotHostOk("cash", "bank_cash")).toBe(true);
    expect(cashSnapshotHostOk("cash", "credit_card")).toBe(true);
  });
  it("still rejects other types", () => {
    expect(cashSnapshotHostOk("cash", "bank_portfolio")).toBe(false);
    expect(cashSnapshotHostOk("cash", "loan")).toBe(false);
    expect(cashSnapshotHostOk("membership", "credit_card")).toBe(false);
    expect(cashSnapshotHostOk("membership", "membership")).toBe(true);
  });
});

describe("credit_card asset class (PR #69 S1)", () => {
  it("is neither us_equity nor cash", () => {
    const cls = resolveDefaultAssetClassForSymbol("EUR", "credit_card");
    expect(cls).toBe("other");
  });
});

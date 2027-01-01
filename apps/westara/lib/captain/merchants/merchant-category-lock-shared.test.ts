import { describe, expect, it } from "vitest";
import {
  isMerchantCategoryLock,
  merchantCategoryForBooking,
  merchantCategoryLockLabel,
} from "@/lib/captain/merchants/merchant-category-lock-shared";

describe("merchant category lock", () => {
  it("accepts a spending category and refuses a non-product label", () => {
    expect(isMerchantCategoryLock("Clothing")).toBe(true);
    expect(isMerchantCategoryLock("Health & Medical")).toBe(true);
    expect(isMerchantCategoryLock("Personal Care")).toBe(true);
    expect(isMerchantCategoryLock("Account transfer")).toBe(false);
    expect(isMerchantCategoryLock("Miscellaneous")).toBe(false);
    expect(isMerchantCategoryLock("Other")).toBe(false);
    expect(isMerchantCategoryLock("Shopping")).toBe(false);
  });

  it("locks the cleaned shop and leaves a person or an unset shop open", () => {
    const locks = [
      { label: "docmorris", category: "Clothing" },
      { label: "shake shack", category: "Restaurants" },
    ];
    expect(merchantCategoryLockLabel("DocMorris")).toBe("docmorris");
    expect(merchantCategoryForBooking("DocMorris", locks)).toBe("Clothing");
    expect(merchantCategoryForBooking("SHAKE SHACK", locks)).toBe(
      "Restaurants",
    );
    expect(merchantCategoryForBooking("Zettle", locks)).toBeNull();
    expect(merchantCategoryForBooking("Mueller Thomas", locks)).toBeNull();
    expect(merchantCategoryForBooking("DocMorris", [])).toBeNull();
    expect(
      merchantCategoryLockLabel(
        "DM Drogerie/Neben Weg 48/Frankfurt am Main/DE",
      ),
    ).not.toBe("weg");
    expect(merchantCategoryLockLabel("EDEKA MARKT/BERLIN/DE")).toBe(
      "edeka markt",
    );
    expect(merchantCategoryLockLabel("REWE KDNR4711234")).toBe("rewe");
  });

  it("ignores a stored category that is not a spending category", () => {
    expect(
      merchantCategoryForBooking("DocMorris", [
        { label: "docmorris", category: "Account transfer" },
      ]),
    ).toBeNull();
  });
});

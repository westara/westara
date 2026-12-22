import { describe, expect, it } from "vitest";

import { localBrandMatch } from "@/lib/captain/budget/budget-local-brand-categories-shared";
import {
  opsBrandLockCategoryDetail,
  opsBrandLockCategoryTitle,
  opsBrandLocksCopy,
  opsBrandShopsSummary,
} from "@/lib/ops/ops-import-brands-shared";

describe("category locks copy", () => {
  it("states the lock once, in German or English", () => {
    expect(opsBrandLocksCopy("en").rule).toMatch(/whole shop name/);
    expect(opsBrandLocksCopy("de").rule).toMatch(/Ladenname/);
    expect(opsBrandLocksCopy("en").noLock).not.toMatch(/Regel/);
  });

  it("names the locked category in the staff language", () => {
    const match = localBrandMatch("REWE SAGT DANKE");
    expect(match?.label).toBe("REWE");
    expect(opsBrandLockCategoryTitle(match, "de")).toBe("Lebensmittel");
    expect(opsBrandLockCategoryTitle(match, "en")).toBe("Groceries");
    expect(opsBrandLockCategoryDetail(match, true, "de")).toMatch(/REWE/);
    expect(opsBrandLockCategoryTitle(null, "de")).toBe("Offen");
    expect(opsBrandLockCategoryDetail(null, true, "en")).toMatch(/budget rule/);
  });

  it("counts shops with European digits", () => {
    expect(opsBrandShopsSummary("de", 1200, 1400, 12, true)).toBe(
      "1.200 von 1.400 Läden",
    );
    expect(opsBrandShopsSummary("en", 12, 80, 8, false)).toBe(
      "80 shops in 8 categories",
    );
  });
});

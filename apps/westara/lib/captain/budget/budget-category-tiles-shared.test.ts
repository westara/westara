import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { BUDGET_CATEGORY_ICON_KEYS } from "@/lib/captain/budget/budget-category-icons-shared";
import {
  BUDGET_CATEGORY_TILE_PRODUCT_TONE,
  CATEGORY_TILE_INCOME_TINTS,
  CATEGORY_TILE_TINT_BY_KEY,
  CATEGORY_TILE_TINT_CSS,
  CATEGORY_TILE_TINT_IDS,
  CATEGORY_TILE_WALLET_ROWS,
  categoryTileTintVarName,
  resolveCategoryTileTintId,
  WESTARA_CATEGORY_TILE_DESIGN,
} from "@/lib/captain/budget/budget-category-tiles-shared";

describe("category tile contract", () => {
  it("locks a 32px squircle quieter than Wallet 36px", () => {
    expect(WESTARA_CATEGORY_TILE_DESIGN.sizePx).toBe(32);
    expect(WESTARA_CATEGORY_TILE_DESIGN.radiusPx).toBe(8);
    expect(WESTARA_CATEGORY_TILE_DESIGN.glyphPx).toBe(18);
    expect(WESTARA_CATEGORY_TILE_DESIGN.strokeWidth).toBe(1.5);
    expect(WESTARA_CATEGORY_TILE_DESIGN.pack).toBe("westara");
    expect(BUDGET_CATEGORY_TILE_PRODUCT_TONE).toBe("wash");
  });

  it("maps every icon key to a known tint token", () => {
    for (const key of BUDGET_CATEGORY_ICON_KEYS) {
      expect(CATEGORY_TILE_TINT_IDS).toContain(CATEGORY_TILE_TINT_BY_KEY[key]);
    }
    for (const id of CATEGORY_TILE_TINT_IDS) {
      expect(CATEGORY_TILE_TINT_CSS[id]).toMatch(/^var\(--captain-/);
      expect(categoryTileTintVarName(id)).toMatch(/^--captain-/);
    }
  });

  it("maps every spend tint onto a Wallet or Westara-only row", () => {
    const income = new Set<string>(CATEGORY_TILE_INCOME_TINTS);
    const spendIds = CATEGORY_TILE_TINT_IDS.filter((id) => !income.has(id));
    expect(CATEGORY_TILE_WALLET_ROWS.map((row) => row.tint).sort()).toEqual(
      [...spendIds].sort(),
    );
  });

  it("keeps gold for income and off spend (not BTC, not P&L green)", () => {
    expect(resolveCategoryTileTintId("Salary — Full-time")).toBe("gold");
    expect(resolveCategoryTileTintId("Dividends & Interest")).toBe("gold");
    expect(resolveCategoryTileTintId("Government Benefits")).toBe("gold");
    expect(resolveCategoryTileTintId("Transfers In")).toBe("goldDim");
    expect(resolveCategoryTileTintId("Restaurants")).toBe("food");
    expect(resolveCategoryTileTintId("Groceries")).toBe("shop");
    expect(resolveCategoryTileTintId("Clothing")).toBe("shop");
    expect(resolveCategoryTileTintId("Traveling")).toBe("leisure");
    expect(resolveCategoryTileTintId("Transport")).toBe("daily");
    expect(resolveCategoryTileTintId("Utilities")).toBe("services");
    expect(resolveCategoryTileTintId("Insurance")).toBe("services");
    expect(resolveCategoryTileTintId("Subscriptions")).toBe("services");
    expect(resolveCategoryTileTintId("Entertainment & Sport")).toBe("rose");
    expect(resolveCategoryTileTintId("Donations")).toBe("rose");
    expect(resolveCategoryTileTintId("Health & Medical")).toBe("crimson");
    expect(resolveCategoryTileTintId("Rent")).toBe("navy");
    expect(CATEGORY_TILE_TINT_CSS.navy).toBe("var(--captain-tile-navy)");
    expect(resolveCategoryTileTintId("Debt Repayment")).toBe("move");
    expect(resolveCategoryTileTintId("Account transfer")).toBe("move");

    const incomeKeys = new Set([
      "salaryFullTime",
      "salaryPartTime",
      "dividendsInterest",
      "governmentBenefits",
      "capitalReturns",
      "otherIncome",
      "assetSaleProceeds",
      "transfersIn",
      "refunds",
    ]);
    for (const key of BUDGET_CATEGORY_ICON_KEYS) {
      const tint = CATEGORY_TILE_TINT_BY_KEY[key];
      if (incomeKeys.has(key)) {
        expect(CATEGORY_TILE_INCOME_TINTS).toContain(tint);
      } else {
        expect(CATEGORY_TILE_INCOME_TINTS).not.toContain(tint);
      }
    }
  });

  it("lifts housing navy at night and leaves the brand mark", () => {
    const css = readFileSync(
      path.join(process.cwd(), "app/globals.css"),
      "utf8",
    );
    expect(css).toContain("--captain-navy: #0a2540;");
    expect(css).toContain("--captain-tile-navy: #0a2540;");
    expect(css).toContain("--captain-tile-navy: hsl(206 26% 68%);");
  });
});

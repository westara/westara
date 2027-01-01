import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { BUDGET_CATEGORY_ICON_KEYS } from "@/lib/captain/budget/budget-category-icons-shared";
import {
  BUDGET_CATEGORY_TILE_PRODUCT_TONE,
  CATEGORY_TILE_FILL_CSS,
  CATEGORY_TILE_INCOME_TINTS,
  CATEGORY_TILE_PALETTE_META,
  CATEGORY_TILE_TINT_BY_KEY,
  CATEGORY_TILE_TINT_CSS,
  CATEGORY_TILE_TINT_IDS,
  CATEGORY_TILE_WALLET_ROWS,
  categoryTileSolidPaint,
  categoryTileTintCss,
  categoryTileTintVarName,
  resolveCategoryTileTintId,
  WESTARA_CATEGORY_TILE_DESIGN,
} from "@/lib/captain/budget/budget-category-tiles-shared";

/** WCAG relative luminance of an HSL colour. */
function luminance(h: number, s: number, l: number): number {
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const channel = (n: number) => {
    const k = (n + h / 30) % 12;
    const v = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(8) + 0.0722 * channel(4);
}

function hslToLab(h: number, s: number, l: number): [number, number, number] {
  const sn = s / 100;
  const ln = l / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = ln - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const lin = (v: number) =>
    v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  const rl = lin(r + m);
  const gl = lin(g + m);
  const bl = lin(b + m);
  const X = (0.4124564 * rl + 0.3575761 * gl + 0.1804375 * bl) / 0.95047;
  const Y = (0.2126729 * rl + 0.7151522 * gl + 0.072175 * bl) / 1.0;
  const Z = (0.0193339 * rl + 0.119192 * gl + 0.9503041 * bl) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
}

function parseHsl(value: string): [number, number, number] {
  const match = /^hsl\((\d+) (\d+)% (\d+)%\)$/.exec(value);
  if (!match) throw new Error(`Invalid HSL token: ${value}`);
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

describe("category tile contract", () => {
  it("locks a 32px squircle quieter than Wallet 36px", () => {
    expect(WESTARA_CATEGORY_TILE_DESIGN.sizePx).toBe(32);
    expect(WESTARA_CATEGORY_TILE_DESIGN.radiusPx).toBe(8);
    expect(WESTARA_CATEGORY_TILE_DESIGN.glyphPx).toBe(20);
    expect(WESTARA_CATEGORY_TILE_DESIGN.strokeWidth).toBe(1.6);
    expect(WESTARA_CATEGORY_TILE_DESIGN.pack).toBe("westara");
    expect(BUDGET_CATEGORY_TILE_PRODUCT_TONE).toBe("saturated");
  });

  it("defines 12 fills and maps every icon key to a known tint token", () => {
    expect(CATEGORY_TILE_TINT_IDS).toHaveLength(12);
    expect(CATEGORY_TILE_TINT_IDS).not.toContain("shop");
    for (const key of BUDGET_CATEGORY_ICON_KEYS) {
      expect(CATEGORY_TILE_TINT_IDS).toContain(CATEGORY_TILE_TINT_BY_KEY[key]);
    }
    for (const id of CATEGORY_TILE_TINT_IDS) {
      expect(CATEGORY_TILE_TINT_CSS[id]).toMatch(/^var\(--captain-/);
      expect(categoryTileTintVarName(id)).toMatch(/^--captain-/);
    }
    expect(CATEGORY_TILE_PALETTE_META.map((row) => row.id)).toEqual([
      ...CATEGORY_TILE_TINT_IDS,
    ]);
  });

  it("maps every spend tint onto a Wallet or Westara-only row", () => {
    const income = new Set<string>(CATEGORY_TILE_INCOME_TINTS);
    const spendIds = CATEGORY_TILE_TINT_IDS.filter((id) => !income.has(id));
    expect(CATEGORY_TILE_WALLET_ROWS.map((row) => row.tint).sort()).toEqual(
      [...spendIds].sort(),
    );
  });

  it("keeps gold for income and groups spend into 10 semantic buckets", () => {
    expect(resolveCategoryTileTintId("Salary — Full-time")).toBe("gold");
    expect(resolveCategoryTileTintId("Dividends & Interest")).toBe("gold");
    expect(resolveCategoryTileTintId("Government Benefits")).toBe("gold");
    expect(resolveCategoryTileTintId("Transfers In")).toBe("goldDim");
    expect(resolveCategoryTileTintId("Refunds")).toBe("goldDim");

    expect(resolveCategoryTileTintId("Restaurants")).toBe("food");
    expect(resolveCategoryTileTintId("Groceries")).toBe("groceries");
    expect(resolveCategoryTileTintId("Clothing")).toBe("lifestyle");
    expect(resolveCategoryTileTintId("Personal Care")).toBe("lifestyle");
    expect(resolveCategoryTileTintId("Childcare & School")).toBe("lifestyle");
    expect(resolveCategoryTileTintId("Traveling")).toBe("leisure");
    expect(resolveCategoryTileTintId("Transport")).toBe("daily");
    expect(resolveCategoryTileTintId("Rent")).toBe("navy");
    expect(resolveCategoryTileTintId("Utilities")).toBe("navy");
    expect(resolveCategoryTileTintId("Home & Repairs")).toBe("navy");
    expect(resolveCategoryTileTintId("Projects")).toBe("navy");
    expect(CATEGORY_TILE_TINT_CSS.navy).toBe("var(--captain-tile-navy)");
    expect(resolveCategoryTileTintId("Insurance")).toBe("services");
    expect(resolveCategoryTileTintId("Subscriptions")).toBe("services");
    expect(resolveCategoryTileTintId("Fees")).toBe("services");
    expect(resolveCategoryTileTintId("Debt Repayment")).toBe("services");
    expect(resolveCategoryTileTintId("Entertainment & Sport")).toBe("rose");
    expect(resolveCategoryTileTintId("Gifts & Events")).toBe("rose");
    expect(resolveCategoryTileTintId("Donations")).toBe("rose");
    expect(resolveCategoryTileTintId("Health & Medical")).toBe("crimson");
    expect(resolveCategoryTileTintId("Savings")).toBe("move");
    expect(resolveCategoryTileTintId("Account transfer")).toBe("move");
    expect(resolveCategoryTileTintId("cash_spent")).toBe("move");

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

  it("routes income Other and custom income to goldDim while keeping transfers neutral", () => {
    expect(resolveCategoryTileTintId("Other", "income")).toBe("goldDim");
    expect(resolveCategoryTileTintId("Side Consulting", "income")).toBe(
      "goldDim",
    );
    expect(resolveCategoryTileTintId("Other", "expense")).toBe("move");
    expect(resolveCategoryTileTintId("Side Consulting", "expense")).toBe(
      "move",
    );
    expect(resolveCategoryTileTintId("Account transfer", "income")).toBe(
      "move",
    );
    expect(categoryTileTintCss("Other", "income")).toBe(
      "var(--captain-gold-dim)",
    );
    expect(categoryTileSolidPaint("Side Consulting", "income")).toEqual({
      backgroundColor: "var(--captain-tile-fill-gold-dim)",
      color: "var(--captain-tile-ink-on-gold)",
    });
  });

  it("paints income gold with a dark glyph and spend with a cream one", () => {
    expect(categoryTileSolidPaint("Salary — Full-time")).toEqual({
      backgroundColor: "var(--captain-tile-fill-gold)",
      color: "var(--captain-tile-ink-on-gold)",
    });
    expect(categoryTileSolidPaint("Groceries")).toEqual({
      backgroundColor: "var(--captain-tile-fill-groceries)",
      color: "var(--captain-tile-ink)",
    });
    expect(categoryTileSolidPaint("Personal Care")).toEqual({
      backgroundColor: "var(--captain-tile-fill-lifestyle)",
      color: "var(--captain-tile-ink)",
    });
    // An unknown category still gets a tile, never an empty one.
    expect(categoryTileSolidPaint("no such category").backgroundColor).toBe(
      "var(--captain-tile-fill-move)",
    );
  });

  it("keeps every glyph readable on its tile, day and night, and synced with palette metadata", () => {
    const css = readFileSync(
      path.join(process.cwd(), "app/globals.css"),
      "utf8",
    );
    const rawValues = (name: string) =>
      [
        ...css.matchAll(
          new RegExp(`${name}: (hsl\\(\\d+ \\d+% \\d+%\\));`, "g"),
        ),
      ]
        .map((m) => m[1] ?? "")
        .filter(Boolean);
    const [cream] = rawValues("--captain-tile-ink").map((v) =>
      luminance(...parseHsl(v)),
    );
    const [dark] = rawValues("--captain-tile-ink-on-gold").map((v) =>
      luminance(...parseHsl(v)),
    );
    const income = new Set<string>(CATEGORY_TILE_INCOME_TINTS);

    for (const meta of CATEGORY_TILE_PALETTE_META) {
      const name = /--[a-z-]+/.exec(CATEGORY_TILE_FILL_CSS[meta.id])?.[0] ?? "";
      const fills = rawValues(name);
      expect(fills, `${name}: one value by day, one by night`).toHaveLength(2);
      expect(fills[0], `${name} day HSL`).toBe(meta.dayFillHsl);
      expect(fills[1], `${name} night HSL`).toBe(meta.nightFillHsl);
      for (const fillHsl of fills) {
        const fill = luminance(...parseHsl(fillHsl));
        const ink = (income.has(meta.id) ? dark : cream) ?? 0;
        const contrast =
          (Math.max(fill, ink) + 0.05) / (Math.min(fill, ink) + 0.05);
        expect(contrast, name).toBeGreaterThanOrEqual(4);
      }
    }
  });

  it("keeps minimum CIELAB separation >= 19 across all 12 day fills", () => {
    const labs = CATEGORY_TILE_PALETTE_META.map((meta) => ({
      id: meta.id,
      lab: hslToLab(...parseHsl(meta.dayFillHsl)),
    }));
    for (let i = 0; i < labs.length; i++) {
      for (let j = i + 1; j < labs.length; j++) {
        const a = labs[i];
        const b = labs[j];
        if (!a || !b) continue;
        const dE = Math.hypot(
          a.lab[0] - b.lab[0],
          a.lab[1] - b.lab[1],
          a.lab[2] - b.lab[2],
        );
        expect(dE, `${a.id} <-> ${b.id}`).toBeGreaterThanOrEqual(19);
      }
    }
  });

  it("keeps the brand navy and removed legacy shop token out of globals.css", () => {
    const css = readFileSync(
      path.join(process.cwd(), "app/globals.css"),
      "utf8",
    );
    expect(css).toContain("--captain-navy: #0a2540;");
    expect(css).not.toContain("--captain-tile-navy: #0a2540;");
    expect(css).not.toContain("--captain-tile-shop:");
    expect(css).not.toContain("--captain-tile-fill-shop:");
  });
});

/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { OpsBudgetTaxonomyColorsPanel } from "@/components/ops/budget-taxonomy-colors-panel";
import { CATEGORY_TILE_TINT_IDS } from "@/lib/captain/budget/budget-category-tiles-shared";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

describe("OpsBudgetTaxonomyColorsPanel", () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  beforeEach(() => {
    document.body.innerHTML = "";
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    host = null;
    document.body.innerHTML = "";
  });

  it("renders all 12 fills, flow-aware income tiles, and no legacy shop bucket", () => {
    act(() => {
      root?.render(<OpsBudgetTaxonomyColorsPanel labelLocale="en" />);
    });

    const text = host?.textContent ?? "";
    const html = host?.innerHTML ?? "";

    expect(text).toContain("Category tile palette (12 fills)");
    expect(text).toContain("Income buckets (2 gold fills)");
    expect(text).toContain("Spending & bookkeeping buckets (10 fills)");

    for (const id of CATEGORY_TILE_TINT_IDS) {
      expect(text).toContain(id);
    }

    expect(text).not.toMatch(/\bshop\b/i);
    expect(html).not.toContain("--captain-tile-fill-shop");
    expect(html).toContain("--captain-tile-fill-groceries");
    expect(html).toContain("--captain-tile-fill-lifestyle");
    expect(html).toContain("--captain-tile-fill-gold-dim");
  });

  it("localizes built-in and system cash_spent labels when DE is selected", () => {
    act(() => {
      root?.render(<OpsBudgetTaxonomyColorsPanel labelLocale="de" />);
    });

    const text = host?.textContent ?? "";
    expect(text).toContain("Lebensmittel");
    expect(text).toContain("Bargeld ausgegeben");
    expect(text).toContain("Miete");
  });
});

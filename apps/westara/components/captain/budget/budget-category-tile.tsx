"use client";

import type { CSSProperties } from "react";

import { BudgetCategoryIcon } from "@/components/captain/budget/budget-category-icon";
import { BUDGET_CATEGORY_ICON_STYLE } from "@/lib/captain/budget/budget-category-icons-shared";
import {
  BUDGET_CATEGORY_TILE_PRODUCT_TONE,
  type CategoryTileTone,
  categoryTileTintCss,
  WESTARA_CATEGORY_TILE_DESIGN,
} from "@/lib/captain/budget/budget-category-tiles-shared";
import { cn } from "@/lib/utils";

type BudgetCategoryTileProps = {
  /** Canonical DB category value (EN). */
  category: string;
  /**
   * `plain` — live Ist-row glyph (no well).
   * `wash` — muted cream tint + darker same-hue glyph (recommended).
   * `saturated` — filled tile + light glyph (Wallet-on-black; lab reject/keep).
   */
  tone?: CategoryTileTone;
  /** Future merchant mark — unused in product lists. */
  logoUrl?: string | null;
  /** Lab letter-mark when `logoUrl` is unset (ALDI-style slot). */
  logoMark?: string | null;
  /**
   * Wash mixes onto the page. `card` uses the product card so a night
   * Übersicht row is not a hole darker than the panel.
   */
  plate?: "page" | "card";
  className?: string;
};

const TILE = WESTARA_CATEGORY_TILE_DESIGN;
/** Cream-plate light for saturated glyphs — not Apple white. */
const SATURATED_GLYPH = "hsl(40 28% 98%)";

function tileSurfaceStyle(
  tone: CategoryTileTone,
  tint: string,
  plate: "page" | "card",
): CSSProperties | undefined {
  if (tone === "plain") return undefined;
  if (tone === "saturated") {
    return { backgroundColor: tint, color: SATURATED_GLYPH };
  }
  const onto = plate === "card" ? "var(--card)" : "var(--background)";
  return {
    backgroundColor: `color-mix(in srgb, ${tint} ${TILE.washMixPct}%, ${onto})`,
    color: `color-mix(in srgb, ${tint} ${TILE.glyphMixPct}%, var(--foreground))`,
  };
}

/**
 * Leading category tile for Ist lists. Default tone is wash (product).
 * `logoUrl` is unused in product — category glyph until enrichment exists.
 */
export function BudgetCategoryTile({
  category,
  tone = BUDGET_CATEGORY_TILE_PRODUCT_TONE,
  logoUrl,
  logoMark,
  plate = "page",
  className,
}: BudgetCategoryTileProps) {
  const tint = categoryTileTintCss(category);
  const showLogo = tone !== "plain" && (Boolean(logoUrl) || Boolean(logoMark));

  if (tone === "plain") {
    return (
      <span
        className={cn("inline-flex shrink-0 items-center", className)}
        aria-hidden
      >
        <BudgetCategoryIcon
          category={category}
          style={BUDGET_CATEGORY_ICON_STYLE}
          className="size-6 text-foreground"
        />
      </span>
    );
  }

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center overflow-hidden",
        TILE.sizeClass,
        TILE.radiusClass,
        className,
      )}
      style={tileSurfaceStyle(tone, tint, plate)}
      aria-hidden
    >
      {showLogo && logoUrl ? (
        <span
          className="size-full bg-cover bg-center bg-no-repeat"
          style={{ backgroundImage: `url(${JSON.stringify(logoUrl)})` }}
        />
      ) : showLogo && logoMark ? (
        <span className="font-sans text-[0.8125rem] font-semibold leading-none tracking-tight">
          {logoMark.slice(0, 2)}
        </span>
      ) : (
        <BudgetCategoryIcon
          category={category}
          style={BUDGET_CATEGORY_ICON_STYLE}
          className={cn(TILE.glyphClass, "text-current")}
        />
      )}
    </span>
  );
}

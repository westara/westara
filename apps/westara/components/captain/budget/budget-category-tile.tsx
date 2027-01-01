"use client";

import type { CSSProperties } from "react";

import { BudgetCategoryIcon } from "@/components/captain/budget/budget-category-icon";
import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import { BUDGET_CATEGORY_ICON_STYLE } from "@/lib/captain/budget/budget-category-icons-shared";
import {
  BUDGET_CATEGORY_TILE_PRODUCT_TONE,
  type CategoryTileTone,
  categoryTileSolidPaint,
  resolveCategoryTileTintId,
  WESTARA_CATEGORY_TILE_DESIGN,
} from "@/lib/captain/budget/budget-category-tiles-shared";
import { cn } from "@/lib/utils";

type BudgetCategoryTileProps = {
  /** Canonical DB category value (EN). */
  category: string;
  /** Optional flow so income `Other` and custom income render in goldDim. */
  flow?: BudgetFlow;
  /**
   * `saturated` — solid warm tile, softly filled light glyph (product).
   * `plain` — glyph only, no well.
   */
  tone?: CategoryTileTone;
  /** Future merchant mark — unused in product lists. */
  logoUrl?: string | null;
  /** Lab letter-mark when `logoUrl` is unset (ALDI-style slot). */
  logoMark?: string | null;
  className?: string;
};

const TILE = WESTARA_CATEGORY_TILE_DESIGN;

/**
 * Leading category tile for Ist lists. Default tone is the solid tile.
 * `logoUrl` is unused in product — category glyph until enrichment exists.
 */
export function BudgetCategoryTile({
  category,
  flow,
  tone = BUDGET_CATEGORY_TILE_PRODUCT_TONE,
  logoUrl,
  logoMark,
  className,
}: BudgetCategoryTileProps) {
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

  const tintId = resolveCategoryTileTintId(category, flow);
  const paint = categoryTileSolidPaint(category, flow);

  return (
    <span
      className={cn(
        "captain-category-tile inline-flex shrink-0 items-center justify-center overflow-hidden",
        TILE.sizeClass,
        TILE.radiusClass,
        className,
      )}
      data-category-tint={tintId}
      style={
        {
          "--captain-tile-bg": paint.backgroundColor,
          "--captain-tile-fg": paint.color,
        } as CSSProperties
      }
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
          className={cn(
            TILE.glyphClass,
            // The main shape is softly filled by day too, as it is at night.
            "text-current [&_g]:fill-current [&_g]:[fill-opacity:0.2]",
          )}
        />
      )}
    </span>
  );
}

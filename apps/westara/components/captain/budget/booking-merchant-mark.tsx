"use client";

import Image from "next/image";
import { useState } from "react";

import {
  BudgetInboxCategoryTile,
  BudgetInboxSplitMark,
} from "@/components/captain/budget/budget-inbox-split-mark";
import { useCaptainTheme } from "@/hooks/use-captain-theme";
import { useMerchantLogoDomain } from "@/hooks/use-merchant-logo-domain";
import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import { WESTARA_CATEGORY_TILE_DESIGN } from "@/lib/captain/budget/budget-category-tiles-shared";
import {
  merchantLogoBookingSource,
  merchantMonogram,
} from "@/lib/captain/merchants/merchant-logo-shared";
import { cn } from "@/lib/utils";

type BookingMerchantMarkProps = {
  payee: string | null | undefined;
  bankPayee?: string | null;
  category: string;
  flow?: BudgetFlow;
  partCount?: number;
  partsLabel?: string;
  /**
   * No logo: `tile` shows the category glyph, `monogram` the payee's first
   * letter in the same slot (keeps names aligned), `none` renders nothing.
   */
  fallback: "tile" | "monogram" | "none";
  /** Text for the monogram. Defaults to `payee`. */
  monogramLabel?: string | null;
};

/**
 * Merchant logo for a booking, or the category glyph.
 * The image URL carries only a domain.
 */
export function BookingMerchantMark({
  payee,
  bankPayee,
  category,
  flow,
  partCount,
  partsLabel,
  fallback,
  monogramLabel,
}: BookingMerchantMarkProps) {
  const domain = useMerchantLogoDomain(
    merchantLogoBookingSource({ payee, bankPayee, category }),
  );
  const { resolvedTheme } = useCaptainTheme();
  const theme = resolvedTheme === "dark" ? "dark" : "light";
  const markKey = domain == null ? null : `${domain}:${theme}`;
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const showLogo = markKey != null && failedKey !== markKey;

  if (!showLogo) {
    if (fallback === "none") return null;
    if (fallback === "monogram") {
      return (
        <span
          aria-hidden
          className={cn(
            WESTARA_CATEGORY_TILE_DESIGN.sizeClass,
            WESTARA_CATEGORY_TILE_DESIGN.radiusClass,
            "inline-flex shrink-0 items-center justify-center bg-muted/50 text-xs font-medium text-muted-foreground",
          )}
        >
          {merchantMonogram(monogramLabel ?? payee)}
        </span>
      );
    }
    return (
      <BudgetInboxCategoryTile
        category={category}
        flow={flow}
        partCount={partCount}
        partsLabel={partsLabel}
      />
    );
  }

  return (
    <span className="relative inline-flex shrink-0">
      <Image
        src={`/api/merchant-logos/${domain}?theme=${theme}`}
        alt=""
        width={WESTARA_CATEGORY_TILE_DESIGN.sizePx}
        height={WESTARA_CATEGORY_TILE_DESIGN.sizePx}
        unoptimized
        className={cn(
          WESTARA_CATEGORY_TILE_DESIGN.sizeClass,
          WESTARA_CATEGORY_TILE_DESIGN.radiusClass,
          "object-contain",
        )}
        onError={() => setFailedKey(markKey)}
      />
      {partCount != null && partsLabel ? (
        <BudgetInboxSplitMark partCount={partCount} label={partsLabel} />
      ) : null}
    </span>
  );
}

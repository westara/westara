"use client";

import { useAmountHiddenLabel } from "@/hooks/use-uebersicht-copy";
import { cn } from "@/lib/utils";

/**
 * Dots in place of a printed Übersicht figure.
 * Screen readers hear “Betrag ausgeblendet”, never the raw value: hidden
 * amounts must not exist in text nodes, aria-label or title.
 */
export function BridgePrivacyDots({
  dots = "••••",
  className,
}: {
  /**
   * The figure being hidden. Kept for call sites; it is not rendered, so the
   * amount never reaches the accessibility tree.
   */
  text?: string;
  dots?: string;
  className?: string;
}) {
  const hiddenLabel = useAmountHiddenLabel();
  return (
    <>
      <span className={cn("bridge-wealth-hero__mask", className)} aria-hidden>
        {dots}
      </span>
      <span className="sr-only">{hiddenLabel}</span>
    </>
  );
}

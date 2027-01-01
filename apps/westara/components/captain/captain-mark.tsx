"use client";

import Image from "next/image";

import { CaptainMarkSvg } from "@/lib/captain/brand/captain-mark-svg";
import {
  CAPTAIN_MARK_CSS_PALETTE,
  CAPTAIN_MARK_PALETTES,
  type CaptainMarkMode,
  type CaptainMarkVariant,
  WESTARA_BRAND_ASSETS,
} from "@/lib/captain/brand/captain-mark-tokens";
import { cn } from "@/lib/utils";

type CaptainMarkProps = {
  className?: string;
  /** Icon box size in px */
  size?: number;
  /**
   * `auto` follows the active Captain theme via CSS vars on `html.light|dark`
   * (hydration-safe — attribute strings never depend on client theme state).
   * Pass `dark` | `light` to pin a concrete HSL palette (brand lab, previews).
   */
  mode?: CaptainMarkMode | "auto";
  /** Soft gold medallion ring behind the mark */
  framed?: boolean;
  variant?: CaptainMarkVariant;
  title?: string;
  /**
   * Above-fold LCP candidates only (shell brand, auth header).
   * Maps to Next Image `priority` → loading=eager + fetchPriority=high.
   */
  priority?: boolean;
};

/**
 * In-app Westara mark.
 * Production uses the solid metal crane/W PNG on a transparent field
 * (cacao plate reserved for PWA / apple-touch tiles). Lab variants keep the SVG owl.
 */
export function CaptainMark({
  className,
  size = 32,
  mode = "auto",
  framed = false,
  variant = "production",
  title = "Westara mark",
  priority = false,
}: CaptainMarkProps) {
  // Production mark is gold crane on transparent (padding baked into PNG).
  // Lab SVG owls keep a tighter glyph inside the medallion ring.
  const glyph = Math.round(
    size *
      (variant === "production" ? (framed ? 0.88 : 1) : framed ? 0.72 : 0.92),
  );

  if (variant === "production") {
    return (
      <span
        role="img"
        aria-label={title}
        className={cn(
          "inline-flex shrink-0 items-center justify-center overflow-hidden bg-transparent",
          framed &&
            "rounded-xl border border-[var(--captain-gold)]/35 bg-[var(--captain-gold)]/5 shadow-[0_0_20px_var(--captain-gold-glow)]",
          className,
        )}
        style={{
          width: `var(--captain-mark-box, ${size}px)`,
          height: `var(--captain-mark-box, ${size}px)`,
        }}
      >
        <Image
          src={`${WESTARA_BRAND_ASSETS.mark}?v=transparent`}
          alt=""
          width={glyph}
          height={glyph}
          draggable={false}
          className="select-none object-contain bg-transparent"
          priority={priority}
          unoptimized
        />
      </span>
    );
  }

  // Lab variants: Athena owl SVG with concrete or CSS palette
  const palette =
    mode === "auto" ? CAPTAIN_MARK_CSS_PALETTE : CAPTAIN_MARK_PALETTES[mode];

  return (
    <span
      role="img"
      aria-label={title}
      className={cn(
        "inline-flex shrink-0 items-center justify-center",
        framed &&
          "rounded-xl border border-[var(--captain-gold)]/30 bg-[var(--captain-gold)]/10 shadow-[0_0_24px_var(--captain-gold-glow)]",
        className,
      )}
      style={{
        width: `var(--captain-mark-box, ${size}px)`,
        height: `var(--captain-mark-box, ${size}px)`,
      }}
    >
      <CaptainMarkSvg palette={palette} size={glyph} variant={variant} />
    </span>
  );
}

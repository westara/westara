/**
 * JSX tile for brand-lab previews.
 * Production uses the shipped Westara crane PNG tiles; lab variants use SVG.
 */

import Image from "next/image";

import { CaptainMarkSvg } from "@/lib/captain/brand/captain-mark-svg";
import {
  CAPTAIN_MARK_PALETTES,
  type CaptainMarkMode,
  type CaptainMarkVariant,
  captainMarkBorderRadius,
  WESTARA_BRAND_ASSETS,
} from "@/lib/captain/brand/captain-mark-tokens";

export type CaptainMarkArtProps = {
  size: number;
  mode?: CaptainMarkMode;
  variant?: CaptainMarkVariant;
  /** Extra padding for maskable / home-screen icons */
  maskable?: boolean;
};

function ProductionTile({
  size,
  mode,
}: {
  size: number;
  mode: CaptainMarkMode;
}) {
  const src =
    mode === "light"
      ? WESTARA_BRAND_ASSETS.iconLight
      : WESTARA_BRAND_ASSETS.iconDark;

  return (
    <Image
      src={src}
      alt=""
      width={size}
      height={size}
      draggable={false}
      unoptimized
      className="block size-full object-cover"
    />
  );
}

export function CaptainMarkArt({
  size,
  mode = "dark",
  variant = "production",
  maskable = false,
}: CaptainMarkArtProps) {
  if (variant === "production") {
    return (
      <div
        className="flex size-full overflow-hidden"
        style={{
          borderRadius: captainMarkBorderRadius(size, maskable),
        }}
      >
        <ProductionTile size={size} mode={mode} />
      </div>
    );
  }

  const palette = CAPTAIN_MARK_PALETTES[mode];
  const radius = captainMarkBorderRadius(size, maskable);
  const glyphSize = Math.round(size * (maskable ? 0.58 : 0.72));
  const medallionPct = maskable ? "72%" : "88%";

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: palette.bgGradient,
        borderRadius: radius,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          width: medallionPct,
          height: medallionPct,
          borderRadius: maskable ? "24%" : radius,
          border: `3px solid ${palette.medallionBorder}`,
          background: palette.medallion,
          boxShadow: `0 0 ${Math.max(10, size * 0.1)}px ${palette.glow}`,
        }}
      >
        <CaptainMarkSvg palette={palette} size={glyphSize} variant={variant} />
      </div>
    </div>
  );
}

/** @deprecated Use CaptainMarkArt — kept for import stability during migration */
export function PwaIconArt({
  size,
  maskable = false,
}: {
  size: number;
  maskable?: boolean;
}) {
  return <CaptainMarkArt size={size} mode="dark" maskable={maskable} />;
}

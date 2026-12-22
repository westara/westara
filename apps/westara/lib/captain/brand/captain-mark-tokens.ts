/**
 * Product-facing brand mark tokens.
 * Shared primaries / paths / version live in `@captain/brand-shared`
 * (used by marketing + product). SVG palettes stay product-local.
 */

import { WESTARA_BRAND } from "@captain/brand-shared";

export type { WestaraBrandAssetKey } from "@captain/brand-shared";
export {
  WESTARA_BRAND,
  WESTARA_BRAND_ASSETS,
  WESTARA_PWA_ICON_VERSION,
  westaraBrandAbsoluteUrl,
  westaraPwaIconSrc,
} from "@captain/brand-shared";

export type CaptainMarkMode = "dark" | "light";

/**
 * `production` ships the crane/W mark (static brand assets + UI PNG).
 * `legacy` / `wave-laurel` are discarded Athena-owl SVG paths kept only so
 * old call sites typecheck — do not surface in Brand Lab or product chrome.
 */
export type CaptainMarkVariant = "production" | "legacy" | "wave-laurel";

export const CAPTAIN_MARK_VARIANT_LABELS: Record<
  CaptainMarkVariant,
  { title: string; subtitle: string }
> = {
  production: {
    title: "Shipped · Crane W",
    subtitle:
      "Solid metal crane/W — sidebar header, PWA and apple-touch; tab favicon matches marketing",
  },
  legacy: {
    title: "Discarded · Owl",
    subtitle: "Retired Athena owl — not used in product or Brand Lab",
  },
  "wave-laurel": {
    title: "Discarded · Wave base",
    subtitle: "Retired owl lab alternate — not used in product or Brand Lab",
  },
};

/** Full tile palette for brand-lab art (SVG variants + framing). */
export type CaptainMarkPalette = {
  /** Page / tile background gradient */
  bgGradient: string;
  /** Inner medallion fill */
  medallion: string;
  /** Medallion border */
  medallionBorder: string;
  /** Owl face disc / solid fill accent */
  face: string;
  /** Gold accents */
  gold: string;
  /** Eye pupils */
  pupil: string;
  /** Soft outer glow */
  glow: string;
};

/** Load-bearing fills for `CaptainMarkSvg` only (UI + ImageResponse glyph). */
export type CaptainMarkSvgPalette = Pick<
  CaptainMarkPalette,
  "gold" | "face" | "pupil"
>;

export const CAPTAIN_MARK_PALETTES: Record<
  CaptainMarkMode,
  CaptainMarkPalette
> = {
  dark: {
    bgGradient: `linear-gradient(145deg, ${WESTARA_BRAND.navy} 0%, hsl(210 55% 12%) 52%, hsl(210 45% 16%) 100%)`,
    medallion: `radial-gradient(circle at 35% 22%, hsl(${WESTARA_BRAND.goldHsl} / 0.16), transparent 58%), hsl(${WESTARA_BRAND.navyHsl})`,
    medallionBorder: `hsl(${WESTARA_BRAND.goldHsl} / 0.45)`,
    face: WESTARA_BRAND.navy,
    gold: WESTARA_BRAND.gold,
    pupil: "hsl(210 73% 8%)",
    glow: `hsl(${WESTARA_BRAND.goldHsl} / 0.22)`,
  },
  light: {
    bgGradient:
      "linear-gradient(145deg, hsl(40 28% 98%) 0%, hsl(40 22% 94%) 55%, hsl(38 18% 88%) 100%)",
    medallion: `radial-gradient(circle at 35% 22%, hsl(${WESTARA_BRAND.goldLightHsl} / 0.12), transparent 58%), hsl(40 25% 97%)`,
    medallionBorder: `hsl(${WESTARA_BRAND.goldLightHsl} / 0.5)`,
    face: WESTARA_BRAND.navy,
    gold: `hsl(${WESTARA_BRAND.goldLightHsl})`,
    pupil: "hsl(40 28% 98%)",
    glow: `hsl(${WESTARA_BRAND.goldLightHsl} / 0.18)`,
  },
};

/**
 * In-app SVG palette that follows `html.light` / `html.dark` via CSS vars.
 * Attribute strings are identical on SSR and the client (hydration-safe);
 * actual colors come from theme tokens already applied by the bootstrap script.
 * Prefer this over `CAPTAIN_MARK_PALETTES[resolvedTheme]` in UI components.
 * OG / favicon static PNGs use `WESTARA_BRAND_ASSETS` (no document CSS).
 *
 * Only gold/face/pupil are load-bearing for `CaptainMarkSvg`; framing uses
 * Tailwind CSS vars on the outer span, not this object.
 */
export const CAPTAIN_MARK_CSS_PALETTE: CaptainMarkSvgPalette = {
  face: "var(--captain-mark-face)",
  gold: "var(--captain-gold)",
  pupil: "var(--captain-mark-pupil)",
};

export function captainMarkBorderRadius(
  size: number,
  maskable: boolean,
): string {
  if (maskable) return "28%";
  if (size >= 128) return "22%";
  return size >= 48 ? "20%" : "18%";
}

/**
 * Westara brand assets + install cache-bust — pure, shared by product and marketing.
 * Runtime files live under each app’s `public/brand/` (export scripts keep parity).
 */

import { SITE_PALETTES, WEBSITE_PALETTE } from "./palettes-shared";

const ACTIVE_SITE_PALETTE = SITE_PALETTES[WEBSITE_PALETTE];

/**
 * Brand primaries — active install/OG/splash/marketing tokens derive directly
 * from `SITE_PALETTES[WEBSITE_PALETTE]`, so changing `WEBSITE_PALETTE` updates
 * code tokens and `scripts/brand/apply-brand-palette.py` in lockstep.
 */
export const WESTARA_BRAND = {
  /** Legacy Deep Ocean navy (kept for Deep Ocean optional palette & contrast tests) */
  navy: SITE_PALETTES["deep-ocean"].light.brand,
  navyRgb: "10, 37, 64",
  /** Chocolate dark cacao */
  cacao: SITE_PALETTES.chocolate.light.brand,
  cacaoRgb: "43, 27, 16",
  /** Active dark brand plate (PWA/install/OG/splash) — follows WEBSITE_PALETTE */
  plateDark: ACTIVE_SITE_PALETTE.light.brand,
  /** Active light canvas plate (light trial tiles / cream posts) — follows WEBSITE_PALETTE */
  plateLight: ACTIVE_SITE_PALETTE.light.canvas,
  /** Active ink on dark brand plate — follows WEBSITE_PALETTE */
  onPlateDark: ACTIVE_SITE_PALETTE.light.onBrand,
  /** Active muted ink on light canvas — follows WEBSITE_PALETTE */
  inkMuted: ACTIVE_SITE_PALETTE.light.inkMuted,
  /** Marketing browser chrome themeColor (light / dark) — follows WEBSITE_PALETTE */
  themeColorLight: ACTIVE_SITE_PALETTE.light.canvas,
  themeColorDark: ACTIVE_SITE_PALETTE.dark.canvas,
  gold: ACTIVE_SITE_PALETTE.light.gold,
  goldRgb: "212, 175, 55",
  /** Dark-mode gold as HSL for gradients (≈ #D4AF37) */
  goldHsl: "46 65% 52%",
  /** Light-mode gold — slightly deeper for contrast on cream */
  goldLightHsl: "43 58% 42%",
  navyHsl: "210 73% 15%",
  /** Mode-stable solid CTA fill (auth / marketing buttons) */
  goldCta: ACTIVE_SITE_PALETTE.light.champagne,
  /** Cream plate for light *trial* install tiles — follows WEBSITE_PALETTE */
  creamPlate: ACTIVE_SITE_PALETTE.light.canvas,
  /** Default install / PWA plate — follows WEBSITE_PALETTE */
  installBlack: ACTIVE_SITE_PALETTE.light.brand,
} as const;

/**
 * Cache-bust query for PWA / apple-touch / favicon / shell mark URLs.
 * Bump together with product SW `CACHE_VERSION` and cutover.md on glyph changes.
 * **One constant for product + marketing** — never hard-code `?v=` in app layouts.
 */
export const WESTARA_PWA_ICON_VERSION = "crane12";

/** Append install-icon cache-bust query to a brand asset path. */
export function westaraPwaIconSrc(path: string): string {
  const sep = path.includes("?") ? "&" : "?";
  return `${path}${sep}v=${WESTARA_PWA_ICON_VERSION}`;
}

/** Public paths for static Westara brand tiles (under `public/`). */
export const WESTARA_BRAND_ASSETS = {
  /** Full-bleed cacao app icon (legacy store-style) */
  icon: "/brand/westara-icon.png",
  /** Dark PWA-aligned tile — gold on dark cacao (install family) */
  iconDark: "/brand/westara-icon-dark.png",
  /** Light trial tile - gold on cream (trial only; not install default) */
  iconLight: "/brand/westara-icon-light.png",
  /**
   * Header / in-app chrome mark — solid metal crane on transparent.
   * 128×128 (~8 KB) so shell LCP is not a 800×800 download at 32–56 px.
   */
  mark: "/brand/westara-mark-128.png",
  /** Report PDF + email embed — transparent gold mark */
  mark64: "/brand/westara-mark-64.png",
  /** Intermediate transparent mark (rare / export ladder) */
  mark256: "/brand/westara-mark-256.png",
  /** Full-res 800×800 mark for schema/OG masters and rare high-res surfaces */
  markFull: "/brand/westara-mark.png",
  /** Cacao-plate mark for rare badge contexts. */
  markCacao: "/brand/westara-mark-cacao.png",
  appleTouch: "/brand/apple-touch-icon.png",
  /**
   * Browser tab — 64×64 transparent gold crane.
   * Same bytes at `public/favicon.png` and `app/icon.png` on product and marketing.
   */
  tabFavicon: "/favicon.png",
  /** Plate sizes from export-solid-favicon.py. Not the live tab icon. */
  faviconDark16: "/brand/favicon-16-dark.png",
  faviconLight16: "/brand/favicon-16-light.png",
  faviconDark32: "/brand/favicon-32-dark.png",
  faviconLight32: "/brand/favicon-32-light.png",
  faviconSvg: "/brand/favicon.svg",
  faviconIco: "/brand/favicon.ico",
  pwa192: "/brand/pwa-192.png",
  pwa512: "/brand/pwa-512.png",
  pwa1024: "/brand/pwa-1024.png",
  pwaMaskable512: "/brand/pwa-maskable-512.png",
  /** Light trial install sizes — not wired to manifest */
  pwaLight192: "/brand/pwa-light-192.png",
  pwaLight512: "/brand/pwa-light-512.png",
  pwaLight1024: "/brand/pwa-light-1024.png",
  appleTouchLight: "/brand/apple-touch-icon-light.png",
  og: "/brand/og-default.jpg",
} as const;

export type WestaraBrandAssetKey = keyof typeof WESTARA_BRAND_ASSETS;

/**
 * Absolute URL for a public brand path (email, PDF remote fetch, etc.).
 * `origin` must be the app origin that serves `/brand/*` (product or marketing).
 */
export function westaraBrandAbsoluteUrl(
  origin: string,
  path: string,
  options?: { cacheBust?: boolean },
): string {
  const base = origin.replace(/\/$/, "");
  const normalized = path.startsWith("/") ? path : `/${path}`;
  const withV =
    options?.cacheBust === false ? normalized : westaraPwaIconSrc(normalized);
  return `${base}${withV}`;
}

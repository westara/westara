/**
 * Brand lockup rules — surfaces that show mark + optional wordmark.
 * Pure policy; renderers live in product/marketing/email.
 */

import { WESTARA_BRAND, WESTARA_BRAND_ASSETS } from "./assets-shared";

/** Where the crane mark appears and which file size. */
export const WESTARA_LOCKUP_SURFACES = {
  shellHeader: {
    asset: "mark" as const,
    path: WESTARA_BRAND_ASSETS.mark,
    wordmark: true,
    plate: "transparent" as const,
    note: "Captain shell / marketing header — LCP-sized 128",
  },
  reportPdf: {
    asset: "mark64" as const,
    path: WESTARA_BRAND_ASSETS.mark64,
    wordmark: true,
    plate: "transparent" as const,
    note: "PDF header embed — 64px transparent metal",
  },
  transactionalEmail: {
    asset: "mark" as const,
    path: WESTARA_BRAND_ASSETS.mark,
    wordmark: true,
    plate: "transparent" as const,
    note: "Auth / invite HTML — 40px crane beside a 17px wordmark, absolute URL to product origin",
  },
  pwaInstall: {
    asset: "pwa512" as const,
    path: WESTARA_BRAND_ASSETS.pwa512,
    wordmark: false,
    plate: "chocolate" as const,
    note: "Home-screen / Dock – Chocolate plate (#2B1B10) ~80% fill",
  },
  socialOg: {
    asset: "og" as const,
    path: WESTARA_BRAND_ASSETS.og,
    wordmark: false,
    plate: "chocolate" as const,
    note: "Open Graph 1200×630 – solid metal crane on Chocolate; title in OG meta",
  },
} as const;

/** Accessibility: gold is accent only — never long body copy. */
export const WESTARA_BRAND_A11Y = {
  /** Gold as primary paragraph text */
  goldAsBodyText: false,
  /** Gold on Chocolate / dark shell as accent glyph or hairline */
  goldAccentOnCacao: true,
  /** Chocolate cacao body on cream / light surfaces */
  cacaoOnCream: true,
  /** Prefer semantic tokens over raw hex in product UI */
  preferCssTokens: true,
  note: "WCAG body contrast: use --foreground / cacao; gold for accents, CTAs, marks only",
} as const;

/** External / press do–don’t (see docs/brand/public-kit.md). */
export const WESTARA_BRAND_EXTERNAL_DO = [
  "Use the transparent metal crane for digital logos on light or dark UIs",
  "Keep clear space ≥ ¼ of mark height on all sides",
  "Pair with the wordmark “Westara” in Source Serif 4 semibold when space allows",
  "Cite product as Westara Software when disambiguating in press or SEO",
] as const;

export const WESTARA_BRAND_EXTERNAL_DONT = [
  "Recolor the mark (no pink, no flat single-hue rebrands)",
  "Add drop shadows, bevels, or outline strokes to the glyph",
  "Use light cream trial PWA tiles as the public logo",
  "Stretch or rotate the mark",
  "Use gold (#D4AF37) as long-form body text on cream",
] as const;

/** Chrome lockup: name only. Entity string is SEO/press — not the header. */
export const WESTARA_BRAND_WORDMARK = {
  name: "Westara",
  softwareEntity: "Westara Software",
  colorOnLight: WESTARA_BRAND.cacao,
  colorOnDark: "#F5F2EA",
  fontHint: "Source Serif 4 · semibold for lockups",
} as const;

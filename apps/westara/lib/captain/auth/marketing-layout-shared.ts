/**
 * Public marketing layout tokens — mobile-first rhythm for /plans and auth landing sections.
 * Clean Light act stages: full-bleed contrast between sections (not one continuous wash).
 * Motion utilities live in `app/globals.css` (`.marketing-*`).
 */

import { cn } from "@/lib/utils";

/**
 * Clean Light stage roles (full-bleed).
 * Rhythm: keylight → band → void → band → void → band → void → vault → warm → ceremony.
 * Never warm-on-warm consecutive acts.
 */
export type MarketingLandingStage =
  | "void"
  | "band"
  | "warm"
  | "vault"
  | "ceremony";

/** Section outer shell — full-bleed stage + vertical padding. */
export const MARKETING_LANDING_SECTION_CLASS = "marketing-act scroll-mt-24";

/**
 * @deprecated Prefer `stage: "band"`. Kept for call sites during migration.
 */
export const MARKETING_LANDING_SECTION_BAND_BLEED_CLASS = "";

/** @deprecated Prefer stage tokens in CSS. */
export const MARKETING_LANDING_SECTION_BAND_ALT_CLASS = "";

export function marketingLandingSectionClass(options?: {
  /** Clean Light act stage (preferred). */
  stage?: MarketingLandingStage;
  /**
   * @deprecated Use `stage: "band"`. Maps to cool band for back-compat.
   */
  alternate?: boolean;
  className?: string;
}): string {
  const stage: MarketingLandingStage =
    options?.stage ?? (options?.alternate ? "band" : "void");
  return cn(
    MARKETING_LANDING_SECTION_CLASS,
    `marketing-act--${stage}`,
    options?.className,
  );
}

/** Inner rail — same max-width + pad as sticky header. */
export const MARKETING_ACT_RAIL_CLASS = "marketing-act-rail";

/** Space between section header and body — whitespace as design element. */
export const MARKETING_LANDING_SECTION_BODY_CLASS = "mt-10 sm:mt-14";

/** Section subtitles — readable on mobile, wider on desktop. */
export const MARKETING_LANDING_SECTION_SUBTITLE_CLASS =
  "mt-4 max-w-[21.5rem] text-base leading-relaxed text-pretty text-muted-foreground min-[420px]:max-w-md sm:mt-5 sm:max-w-2xl sm:text-lg lg:max-w-3xl xl:max-w-[42rem]";

export const MARKETING_LANDING_SECTION_SUBTITLE_CENTERED_CLASS = cn(
  MARKETING_LANDING_SECTION_SUBTITLE_CLASS,
  "mx-auto",
);

/** Footnotes and trust lines below card grids. */
export const MARKETING_LANDING_FOOTNOTE_CLASS =
  "mx-auto mt-8 max-w-[21.5rem] text-sm leading-relaxed text-pretty text-muted-foreground/85 min-[420px]:max-w-md sm:mt-10 sm:max-w-2xl lg:max-w-3xl";

export const MARKETING_LANDING_FOOTNOTE_CENTERED_CLASS = cn(
  MARKETING_LANDING_FOOTNOTE_CLASS,
  "text-center",
);

/**
 * Product cards on acts — solid surface so content sits on the stage
 * (not translucent mush into the wash).
 */
export const MARKETING_LANDING_CARD_CLASS =
  "marketing-landing-card rounded-2xl border border-border/60 bg-card px-4 py-5 sm:px-6 sm:py-7 shadow-sm shadow-foreground/[0.03]";

/** Readable width on phones — avoids edge-to-edge cards and diagrams. */
export const MARKETING_LANDING_MOBILE_READABLE_CLASS =
  "mx-auto w-full max-w-[21.5rem] min-[420px]:max-w-md sm:max-w-lg md:mx-0 md:max-w-none";

/** Card grids — one calm column on mobile, full parent width from md. */
export const MARKETING_LANDING_CARD_GRID_CLASS =
  "mx-auto grid w-full max-w-[21.5rem] min-[420px]:max-w-md gap-5 sm:max-w-lg sm:gap-6 md:mx-0 md:max-w-none lg:gap-8 xl:gap-10";

/** Two-column storytelling blocks — stack with readable width until lg. */
export const MARKETING_LANDING_SPLIT_CLASS =
  "mx-auto grid w-full max-w-[21.5rem] min-[420px]:max-w-md items-start gap-6 sm:max-w-lg sm:gap-8 md:max-w-2xl lg:mx-0 lg:max-w-none lg:grid-cols-2 lg:gap-10 xl:gap-12";

/**
 * Main content wrapper — safe-area aware (pairs with `.marketing-flow-content`).
 * Full marketing pages (welcome/plans) should also add `.marketing-page-rail`
 * so body edges match the sticky header logo / CTAs — or use `.marketing-act-rail`
 * inside full-bleed acts.
 */
export const MARKETING_FLOW_CONTENT_CLASS =
  "marketing-flow-content mx-auto w-full";

/** Gold primary CTA — calm press scale via `.marketing-primary-cta`. */
export const MARKETING_PRIMARY_CTA_CLASS =
  "marketing-primary-cta captain-touch captain-bg-gold captain-bg-gold-hover h-12 min-h-12 font-semibold captain-text-on-gold sm:h-11 sm:min-h-11";

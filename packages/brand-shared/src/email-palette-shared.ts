/**
 * Email colours, derived from a website palette.
 *
 * Mail has no CSS variables: the colours are printed into every message. So
 * the template reads roles from here, and this file reads them from
 * `SITE_PALETTES`. Mails follow `WEBSITE_PALETTE`; change that one value (or
 * a palette's own hex) and every mail sent from then on follows, light and
 * dark. Never put a colour in a mail builder: `email-palette-shared.test.ts`
 * and the preview catalog test fail on one.
 */

import { opaqueColor } from "./contrast-shared";
import {
  type ColorMode,
  SITE_PALETTES,
  type SitePaletteId,
  WEBSITE_PALETTE,
} from "./palettes-shared";

/** The palette every mail uses. Follows the website on purpose. */
export const WESTARA_EMAIL_PALETTE: SitePaletteId = WEBSITE_PALETTE;

export type WestaraEmailColors = {
  /** Behind the letter. */
  canvas: string;
  /** The letter itself. */
  page: string;
  /** Quotes and boxes inside the letter. */
  panel: string;
  headline: string;
  ink: string;
  muted: string;
  link: string;
  hairline: string;
  /** Edge of a quote. Never text. */
  accent: string;
  cta: string;
  ctaText: string;
};

/**
 * Colours of one mode. Every value is an opaque hex: Outlook drops `rgba()`,
 * so translucent palette values are mixed with the ground they sit on.
 */
function emailColorsForMode(
  id: SitePaletteId,
  mode: ColorMode,
): WestaraEmailColors {
  const roles = SITE_PALETTES[id][mode];
  // By night the letter is lighter than its canvas, by day it is brighter.
  const page = mode === "light" ? roles.card : roles.canvasDeep;
  return {
    canvas: mode === "light" ? roles.canvasAlt : roles.canvas,
    page,
    panel: mode === "light" ? roles.canvasAlt : roles.card,
    headline: roles.ink,
    ink: roles.ink,
    muted: roles.inkSoft,
    link: roles.goldInk,
    hairline: opaqueColor(roles.line, page),
    accent: roles.gold,
    cta: roles.cta,
    ctaText: roles.ctaInk,
  };
}

export function westaraEmailColors(
  id: SitePaletteId = WESTARA_EMAIL_PALETTE,
): Readonly<Record<ColorMode, WestaraEmailColors>> {
  return {
    light: emailColorsForMode(id, "light"),
    dark: emailColorsForMode(id, "dark"),
  };
}
